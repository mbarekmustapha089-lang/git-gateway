/**
 * Loads Stripe.js from Stripe's CDN (required by Stripe for PCI compliance) and the
 * publishable key from our own payment server. Card data is entered into Stripe-hosted
 * fields and never touches this website's code or server.
 */

declare global {
  interface Window {
    Stripe?: (key: string, options?: Record<string, unknown>) => any;
  }
}

export const PAYMENT_FAILED_MESSAGE =
  'Payment unsuccessful – Invalid payment information. Please check your card details and try again.';

export const ALLOWED_CARD_BRANDS = ['visa', 'mastercard'];

let stripePromise: Promise<any | null> | null = null;

const loadStripeScript = () =>
  new Promise<void>((resolve, reject) => {
    if (window.Stripe) return resolve();
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://js.stripe.com/v3/"]');
    const script = existing || document.createElement('script');
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('Stripe.js failed to load')));
    if (!existing) {
      script.src = 'https://js.stripe.com/v3/';
      script.async = true;
      document.head.appendChild(script);
    }
  });

/** Resolves to a Stripe instance, or null when card payments are not available. */
export const getStripe = (): Promise<any | null> => {
  if (!stripePromise) {
    stripePromise = (async () => {
      const res = await fetch('/api/payments/config', { cache: 'no-store' });
      if (!res.ok) return null;
      const cfg = await res.json();
      if (!cfg?.available || typeof cfg.publishableKey !== 'string') return null;
      await loadStripeScript();
      return window.Stripe ? window.Stripe(cfg.publishableKey, { locale: 'de' }) : null;
    })().catch((e) => {
      console.error('Card payments unavailable', e);
      stripePromise = null;
      return null;
    });
  }
  return stripePromise;
};
