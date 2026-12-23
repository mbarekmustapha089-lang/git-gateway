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

  const secretIsTest = secretKey.startsWith("sk_test_") || secretKey.startsWith("rk_test_");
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
async function verifyPaymentIntent(secretKey: string, paymentIntentId: string, expectedOrderNumber?: string) {
  const pi = await stripe(secretKey, "GET", `/payment_intents/${encodeURIComponent(paymentIntentId)}`, {
    "expand[]": "latest_charge",
  });

  // Bind verification to the order created by this checkout; never accept an unrelated PaymentIntent.
  if (expectedOrderNumber && pi.metadata?.order_number !== expectedOrderNumber) {
    return { state: "rejected" as const, reason: "order_mismatch" };
  }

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


/** Build a basic PDF payment receipt without an extra runtime dependency. */
function pdfText(value: unknown) {
  return String(value ?? "").replace(/€/g, "EUR").replace(/[–—]/g, "-")
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue")
    .replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss")
    .replace(/[^\x20-\x7E]/g, "?").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}
function createReceiptPdf(lines: string[]) {
  const commands = ["BT", "/F1 10 Tf", "50 790 Td", "14 TL"];
  for (const line of lines.slice(0, 48)) commands.push(`(${pdfText(line)}) Tj`, "T*");
  commands.push("ET");
  const stream = commands.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>
stream
${stream}
endstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((obj, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj
${obj}
endobj
`; });
  const xref = pdf.length;
  pdf += `xref
0 ${objects.length + 1}
0000000000 65535 f 
`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n 
`;
  pdf += `trailer
<< /Size ${objects.length + 1} /Root 1 0 R >>
startxref
${xref}
%%EOF`;
  return btoa(pdf);
}

/** Send a payment receipt only after Stripe confirms the PaymentIntent succeeded. */
async function sendOrderReceipt(secretKey: string, paymentIntentId: string) {
  const apiKey = process.env.RESEND_API_KEY || "";
  const from = process.env.EMAIL_FROM || "";
  if (!apiKey || !from) return false;
  const pi = await stripe(secretKey, "GET", `/payment_intents/${encodeURIComponent(paymentIntentId)}`);
  if (pi.status !== "succeeded") return false;
  const meta = pi.metadata || {};
  const email = String(meta.customer_email || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  if (meta.confirmation_email_sent === "true") return true;
  const orderNumber = String(meta.order_number || pi.id);
  const count = Math.min(30, Math.max(0, Number(meta.order_item_count) || 0));
  const items: Array<{name:string;size:string;color:string;quantity:number;totalPrice:number}> = [];
  for (let i=0;i<count;i++) {
    try {
      const item=JSON.parse(String(meta[`order_item_${i}`] || "{}"));
      items.push({name:String(item.name||"Artikel").slice(0,100),size:String(item.size||"").slice(0,30),color:String(item.color||"").slice(0,50),quantity:Math.max(1,Math.min(999,Number(item.quantity)||1)),totalPrice:Math.max(0,Number(item.totalPrice)||0)});
    } catch {}
  }
  const total=(Number(pi.amount)||0)/100;
  const customerName=String(meta.customer_name||"");
  const lines=[
    process.env.INVOICE_SELLER_NAME || "TH SPORTWELT",
    "ZAHLUNGSBELEG UND BESTELLUEBERSICHT",
    "",
    `Bestellnummer: ${orderNumber}`,
    `Datum: ${new Date((pi.created || Date.now()/1000)*1000).toLocaleDateString("de-DE")}`,
    `Kunde: ${customerName}`,
    `E-Mail: ${email}`,
    `Lieferadresse: ${meta.customer_street||""}, ${meta.customer_zip||""} ${meta.customer_city||""}`,
    "",
    "BESTELLTE ARTIKEL"
  ];
  items.forEach(item=>lines.push(`${item.quantity} x ${item.name}${item.size?` | Groesse: ${item.size}`:""}${item.color?` | Farbe: ${item.color}`:""} | ${item.totalPrice.toFixed(2)} EUR`));
  lines.push("",`Gesamtbetrag bezahlt: ${total.toFixed(2)} EUR`,"Zahlungsart: Kreditkarte","Zahlungsstatus: Erfolgreich bestaetigt",`Stripe-Transaktion: ${pi.id}`,"","Dies ist ein Zahlungsbeleg und keine steuerliche Rechnung.");
  const pdf=createReceiptPdf(lines);
  const safeName=customerName.replace(/[&<>"]/g,"");
  const html=`<div style="font-family:Arial,sans-serif;color:#172033;max-width:620px;margin:auto"><h2>Vielen Dank fuer deine Bestellung bei TH SPORTWELT!</h2><p>Hallo ${safeName},</p><p>deine Kartenzahlung wurde erfolgreich bestaetigt.</p><p><strong>Bestellnummer:</strong> ${orderNumber}<br><strong>Gesamtbetrag:</strong> ${total.toFixed(2)} EUR</p><p>Im Anhang findest du deinen Zahlungsbeleg mit der Bestelluebersicht als PDF.</p><p>Sportliche Gruesse<br>TH SPORTWELT</p></div>`;
  const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${apiKey}`,"Content-Type":"application/json","Idempotency-Key":`th-sportwelt-order-${orderNumber}`},body:JSON.stringify({from,to:[email],subject:`Bestellbestaetigung ${orderNumber} - TH SPORTWELT`,html,attachments:[{filename:`Zahlungsbeleg-${orderNumber}.pdf`,content:pdf}]})});
  if(!response.ok){console.error("Order confirmation email failed",response.status,await response.text().catch(()=>""));return false;}
  await stripe(secretKey,"POST",`/payment_intents/${encodeURIComponent(paymentIntentId)}`,{"metadata[confirmation_email_sent]":"true"});
  return true;
}

function respond(result: Awaited<ReturnType<typeof verifyPaymentIntent>>, confirmationEmailSent = false) {
  if (result.state === "succeeded") {
    return json({
      ok: true,
      status: "succeeded",
      transactionId: result.transactionId,
      orderNumber: result.orderNumber,
      amount: result.amount,
      confirmationEmailSent,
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

  // The charged amount must match the cart items plus the destination-specific shipping fee.
  if (items.length < 1 || items.length > 30 || items.some((i) => !Number.isFinite(Number(i?.totalPrice)) || Number(i.totalPrice) <= 0 || !Number.isInteger(Number(i?.quantity)) || Number(i.quantity) < 1 || Number(i.quantity) > 999)) {
    return rejected("invalid_items", 400);
  }
  const itemsCents = Math.round(items.reduce((s, i) => s + Number(i.totalPrice), 0) * 100);
  const country = typeof body?.customer?.country === "string" ? body.customer.country : "DE";
  const euCountries = new Set(["DE", "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"]);
  if (!euCountries.has(country)) return rejected("invalid_request", 400);
  const shippingCents = country === "DE" ? (itemsCents >= 5000 ? 0 : 495) : 990;
  const validTotals = [itemsCents + shippingCents];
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
    const orderItems = items.slice(0, 30).map((item) => ({ name: String(item?.name || 'Artikel').slice(0, 100), size: String(item?.size || '').slice(0, 30), color: String(item?.color || '').slice(0, 50), quantity: Math.max(1, Math.min(999, Number(item?.quantity) || 1)), totalPrice: Math.max(0, Number(item?.totalPrice) || 0) }));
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
        "metadata[customer_email]": String(customer.email || "").slice(0, 200),
        "metadata[customer_name]": String(customer.name || "").slice(0, 200),
        "metadata[customer_street]": String(customer.street || "").slice(0, 200),
        "metadata[customer_zip]": String(customer.zip || "").slice(0, 30),
        "metadata[customer_city]": String(customer.city || "").slice(0, 100),
        "metadata[customer_country]": country,
        "metadata[order_item_count]": String(orderItems.length),
        ...Object.fromEntries(orderItems.map((item, index) => [`metadata[order_item_${index}]`, JSON.stringify(item).slice(0, 500)])),
        ...(typeof customer.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)
          ? { receipt_email: customer.email.slice(0, 200) }
          : {})
      },
      `charge-${orderNumber}-${paymentMethodId}`,
    );

    const verified = await verifyPaymentIntent(keys.secretKey, pi.id, orderNumber);
    const emailSent = verified.state === 'succeeded' ? await sendOrderReceipt(keys.secretKey, pi.id).catch((error) => { console.error('Order receipt email error', error); return false; }) : false;
    return respond(verified, emailSent);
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
    const orderNumber = typeof body?.orderNumber === "string" ? body.orderNumber : "";
    if (!/^SW-DE-\d{6}$/.test(orderNumber)) return rejected("invalid_request", 400);
    const result = await verifyPaymentIntent(keys.secretKey, paymentIntentId, orderNumber);
    // After 3D Secure the payment must be final; anything still pending is not paid.
    if (result.state === "requires_action") return rejected("authentication_failed");
    const emailSent = result.state === 'succeeded' ? await sendOrderReceipt(keys.secretKey, paymentIntentId).catch((error) => { console.error('Order receipt email error', error); return false; }) : false;
    return respond(result, emailSent);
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
