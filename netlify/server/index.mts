import type { Config, Context } from "@netlify/server";

/**
 * Credit card payment verification via Stripe.
 *
 * The browser never sends raw card data here: Stripe.js tokenises the card into a
 * PaymentMethod (pm_...). This server checks the card brand (Visa / Mastercard only),
 * charges it through Stripe and only reports success after Stripe confirms the
 * PaymentIntent as `succeeded`.
 */

const STRIPE_API = "https://api.stripe.com/v1";
const ALLOWED_BRANDS = new Set(["visa", "mastercard"]);
const CURRENCY = "eur";
const MAX_AMOUNT_CENTS = 5_000_000; // 50.000 € safety cap per order

type StripeObject = Record<string, any>;

class PaymentRejected extends Error {}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const rejected = (reason: string, status = 402) => json({ ok: false, reason }, status);

/** Returns the Stripe keys only when they may be used in the current deploy context. */
function getKeys(context: Context) {
  const secretKey = process.env.STRIPE_SECRET_KEY || "";
  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY || "";
  if (!secretKey || !publishableKey) return null;

  const secretIsTest = secretKey.startsWith("sk_test_");
  const secretIsLive = secretKey.startsWith("sk_live_") || secretKey.startsWith("rk_live_");
  const publishableIsTest = publishableKey.startsWith("pk_test_");
  const publishableIsLive = publishableKey.startsWith("pk_live_");

  // A secret key and publishable key must belong to the same Stripe mode.
  // In particular, never accept a live secret key with a test publishable key.
  if ((!secretIsTest && !secretIsLive) || (!publishableIsTest && !publishableIsLive)) return null;
  if (secretIsTest !== publishableIsTest || secretIsLive !== publishableIsLive) return null;
  void context;

  return { secretKey, publishableKey };
}

async function stripe(
  secretKey: string,
  method: "GET" | "POST",
  path: string,
  params?: Record<string, string>,
  idempotencyKey?: string,
): Promise<StripeObject> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
    "Stripe-Version": "2024-06-20",
  };
  let url = `${STRIPE_API}${path}`;
  let body: string | undefined;
  if (params) {
    const encoded = new URLSearchParams(params).toString();
    if (method === "GET") url += `?${encoded}`;
    else {
      body = encoded;
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    }
  }
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  const res = await fetch(url, { method, headers, body });
  const data = (await res.json().catch(() => ({}))) as StripeObject;
  if (!res.ok) {
    // Card errors (declined, incorrect_cvc, expired_card, incorrect_number, ...) and
    // any other provider error are treated as a rejected payment.
    const err = data?.error || {};
    // Log Stripe's request ID and decline details for diagnosis. Never log card data or secrets.
    console.warn("Stripe rejected request", {
      path,
      httpStatus: res.status,
      requestId: res.headers.get("request-id"),
      type: err.type,
      code: err.code,
      declineCode: err.decline_code,
      message: err.message,
    });
    throw new PaymentRejected(err.decline_code || err.code || err.type || "provider_error");
  }
  return data;
}

/**
 * Final authority on whether an order is paid. Re-reads the PaymentIntent from Stripe
 * and only accepts it if Stripe reports it as succeeded with a Visa/Mastercard card
 * that passed the CVC check.
 */
async function verifyPaymentIntent(secretKey: string, paymentIntentId: string) {
  const pi = await stripe(secretKey, "GET", `/payment_intents/${encodeURIComponent(paymentIntentId)}`, {
    "expand[]": "latest_charge",
  });

  if (pi.status === "requires_action" && pi.next_action) {
    return { state: "requires_action" as const, clientSecret: pi.client_secret as string, paymentIntentId: pi.id };
  }
  if (pi.status !== "succeeded") {
    return { state: "rejected" as const, reason: pi.last_payment_error?.code || pi.status };
  }

  const charge = pi.latest_charge as StripeObject | null;
  const card = charge?.payment_method_details?.card;
  if (!charge || charge.paid !== true || charge.status !== "succeeded" || !card) {
    return { state: "rejected" as const, reason: "charge_not_paid" };
  }

  const cvcFailed = card.checks?.cvc_check === "fail";
  const brandNotAllowed = !ALLOWED_BRANDS.has(card.brand);
  if (cvcFailed || brandNotAllowed) {
    // Money was captured but the card details do not match our rules: give it back.
    await stripe(secretKey, "POST", "/refunds", { payment_intent: pi.id }, `refund-${pi.id}`).catch((e) =>
      console.error("Refund failed for", pi.id, e),
    );
    return { state: "rejected" as const, reason: cvcFailed ? "incorrect_cvc" : "brand_not_allowed" };
  }

  return {
    state: "succeeded" as const,
    transactionId: pi.id as string,
    orderNumber: (pi.metadata?.order_number as string) || pi.id,
    amount: pi.amount as number,
  };
}

function respond(result: Awaited<ReturnType<typeof verifyPaymentIntent>>) {
  if (result.state === "succeeded") {
    return json({
      ok: true,
      status: "succeeded",
      transactionId: result.transactionId,
      orderNumber: result.orderNumber,
      amount: result.amount,
    });
  }
  if (result.state === "requires_action") {
    return json({
      ok: false,
      status: "requires_action",
      clientSecret: result.clientSecret,
      paymentIntentId: result.paymentIntentId,
    });
  }
  return rejected(result.reason);
}

async function handleConfig(context: Context) {
  const keys = getKeys(context);
  return json({ available: !!keys, publishableKey: keys?.publishableKey ?? null });
}

async function handleCharge(req: Request, context: Context) {
  const keys = getKeys(context);
  if (!keys) return rejected("payments_unavailable", 503);

  const body = (await req.json().catch(() => null)) as StripeObject | null;
  const paymentMethodId = typeof body?.paymentMethodId === "string" ? body.paymentMethodId : "";
  const orderNumber = typeof body?.orderNumber === "string" ? body.orderNumber.slice(0, 40) : "";
  const amount = Number(body?.amountCents);
  const items: StripeObject[] = Array.isArray(body?.items) ? body!.items : [];

  if (!/^pm_[A-Za-z0-9_]+$/.test(paymentMethodId) || !/^SW-DE-\d{6}$/.test(orderNumber)) {
    return rejected("invalid_request", 400);
  }

  // The charged amount must be a positive whole-cent value that matches the cart items
  // (optionally plus the regular 4,95 € shipping fee).
  const itemsCents = Math.round(items.reduce((s, i) => s + (Number(i?.totalPrice) || 0), 0) * 100);
  const validTotals = [itemsCents, itemsCents + 495];
  if (!Number.isInteger(amount) || amount < 50 || amount > MAX_AMOUNT_CENTS || !validTotals.includes(amount)) {
    return rejected("invalid_amount", 400);
  }

  try {
    const pm = await stripe(keys.secretKey, "GET", `/payment_methods/${paymentMethodId}`);
    const card = pm.card;
    if (pm.type !== "card" || !card || !ALLOWED_BRANDS.has(card.brand)) {
      return rejected("brand_not_allowed");
    }
    const now = new Date();
    const expired =
      card.exp_year < now.getUTCFullYear() ||
      (card.exp_year === now.getUTCFullYear() && card.exp_month < now.getUTCMonth() + 1);
    if (expired) return rejected("expired_card");

    const customer = body?.customer || {};
    const pi = await stripe(
      keys.secretKey,
      "POST",
      "/payment_intents",
      {
        amount: String(amount),
        currency: CURRENCY,
        payment_method: paymentMethodId,
        "payment_method_types[]": "card",
        confirm: "true",
        // Prefer an active 3D Secure challenge (for example, bank app approval/pushTAN). The issuer makes the final decision.
        "payment_method_options[card][request_three_d_secure]": "challenge",
        description: `TH Sportwelt Bestellung ${orderNumber}`,
        "metadata[order_number]": orderNumber,
        ...(typeof customer.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)
          ? { receipt_email: customer.email.slice(0, 200) }
          : {}),
        ...(typeof customer.name === "string" ? { "metadata[customer_name]": customer.name.slice(0, 200) } : {}),
      },
      `charge-${orderNumber}-${paymentMethodId}`,
    );

    return respond(await verifyPaymentIntent(keys.secretKey, pi.id));
  } catch (e) {
    if (e instanceof PaymentRejected) return rejected(e.message);
    console.error("Payment error", e);
    return rejected("provider_error", 502);
  }
}

async function handleVerify(req: Request, context: Context) {
  const keys = getKeys(context);
  if (!keys) return rejected("payments_unavailable", 503);

  const body = (await req.json().catch(() => null)) as StripeObject | null;
  const paymentIntentId = typeof body?.paymentIntentId === "string" ? body.paymentIntentId : "";
  if (!/^pi_[A-Za-z0-9]+$/.test(paymentIntentId)) return rejected("invalid_request", 400);

  try {
    const result = await verifyPaymentIntent(keys.secretKey, paymentIntentId);
    // After 3D Secure the payment must be final; anything still pending is not paid.
    if (result.state === "requires_action") return rejected("authentication_failed");
    return respond(result);
  } catch (e) {
    if (e instanceof PaymentRejected) return rejected(e.message);
    console.error("Payment verification error", e);
    return rejected("provider_error", 502);
  }
}

export default async (req: Request, context: Context) => {
  const { pathname } = new URL(req.url);

  if (pathname === "/api/payments/config" && req.method === "GET") return handleConfig(context);
  if (pathname === "/api/payments/charge" && req.method === "POST") return handleCharge(req, context);
  if (pathname === "/api/payments/verify" && req.method === "POST") return handleVerify(req, context);

  return json({ error: "Not found" }, 404);
};

export const config: Config = {
  path: "/api/payments/*",
  region: "fra",
};
