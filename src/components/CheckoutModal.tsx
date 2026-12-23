import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  CheckCircle2, 
  Building2, 
  Truck, 
  CreditCard, 
  ShieldCheck, 
  Lock, 
  AlertCircle, 
  Settings, 
  Loader2, 
  Printer 
} from 'lucide-react';
import { CartItem, Language } from '../types';
import confetti from 'canvas-confetti';
import { getPaymentConfig, MerchantPaymentConfig } from '../data/paymentConfig';
import { PaymentSettingsModal } from './PaymentSettingsModal';
import { getStripe, PAYMENT_FAILED_MESSAGE, ALLOWED_CARD_BRANDS } from '../utils/stripePayment';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items?: CartItem[];
  cart?: CartItem[];
  total?: number;
  lang: Language;
  onClearCart?: () => void;
  onSuccess?: () => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  items,
  cart,
  total: propTotal,
  lang,
  onClearCart,
  onSuccess
}) => {
  const [step, setStep] = useState<'form' | 'success'>('form');
  const [orderNumber, setOrderNumber] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [confirmationEmailSent, setConfirmationEmailSent] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState<MerchantPaymentConfig>(getPaymentConfig());

  const [form, setForm] = useState({
    clubName: '',
    firstName: '',
    lastName: '',
    email: '',
    street: '',
    zip: '',
    city: '',
    country: 'DE',
    phone: '',
    cardHolder: '',
    notes: ''
  });

  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [cardBrand, setCardBrand] = useState<string>('unknown');
  const stripeRef = useRef<any>(null);
  const cardNumberRef = useRef<any>(null);
  const cardState = useRef({ number: false, expiry: false, cvc: false, invalid: false });
  const cardNumberMount = useRef<HTMLDivElement>(null);
  const cardExpiryMount = useRef<HTMLDivElement>(null);
  const cardCvcMount = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setPaymentConfig(getPaymentConfig());
      setStep('form');
      setIsProcessing(false);
      setPaymentError(null);
      setConfirmationEmailSent(false);
    }
  }, [isOpen]);

  // Mount Stripe's secure card fields into the existing card input slots.
  useEffect(() => {
    if (!isOpen || step !== 'form') return;
    let cancelled = false;
    const mounted: any[] = [];
    cardState.current = { number: false, expiry: false, cvc: false, invalid: false };
    setCardBrand('unknown');

    getStripe().then((stripe) => {
      if (cancelled || !stripe || !cardNumberMount.current || !cardExpiryMount.current || !cardCvcMount.current) return;
      stripeRef.current = stripe;
      const elements = stripe.elements({ locale: 'de' });
      const base = {
        fontSize: '12px',
        lineHeight: '16px',
        color: '#0f172a',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        '::placeholder': { color: '#94a3b8' }
      };
      const classes = { focus: 'ring-1 ring-emerald-500' };
      const number = elements.create('cardNumber', {
        style: { base: { ...base, letterSpacing: '0.05em' }, invalid: { color: '#e11d48' } },
        placeholder: '4532 •••• •••• 8910',
        showIcon: false,
        classes
      });
      const expiry = elements.create('cardExpiry', {
        style: { base: { ...base, textAlign: 'center' }, invalid: { color: '#e11d48' } },
        placeholder: 'MM / YY',
        classes
      });
      const cvc = elements.create('cardCvc', {
        style: { base: { ...base, textAlign: 'center' }, invalid: { color: '#e11d48' } },
        placeholder: 'CVC',
        classes
      });
      number.on('change', (ev: any) => {
        cardState.current.number = ev.complete && !ev.error;
        setCardBrand(ev.brand || 'unknown');
        setPaymentError(null);
      });
      expiry.on('change', (ev: any) => {
        cardState.current.expiry = ev.complete && !ev.error;
        setPaymentError(null);
      });
      cvc.on('change', (ev: any) => {
        cardState.current.cvc = ev.complete && !ev.error;
        setPaymentError(null);
      });
      number.mount(cardNumberMount.current);
      expiry.mount(cardExpiryMount.current);
      cvc.mount(cardCvcMount.current);
      cardNumberRef.current = number;
      mounted.push(number, expiry, cvc);
    });

    return () => {
      cancelled = true;
      mounted.forEach((el) => el.destroy());
      cardNumberRef.current = null;
    };
  }, [isOpen, step]);

  if (!isOpen) return null;

  const checkoutItems: CartItem[] = items || cart || [];
  const subtotal = checkoutItems.reduce((sum, item) => sum + (item.totalPrice || 0), 0);
  const shipping = subtotal === 0 ? 0 : form.country === 'DE' ? (subtotal >= 50 ? 0 : 4.95) : 9.90;
  const calculatedTotal = subtotal + shipping;
  // Always recalculate from the selected destination so EU shipping cannot be bypassed by a stale parent total.
  const total = calculatedTotal;

  // Card brand label (only Visa and Mastercard are accepted)
  const brandLabel = cardBrand === 'visa' ? 'Visa' : cardBrand === 'mastercard' ? 'Mastercard' : 'Kreditkarte';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessing) return;
    setPaymentError(null);

    const paymentErrorMessage = (reason?: string) => {
      const messages: Record<string, string> = {
        payments_unavailable: 'Die Kartenzahlung ist momentan nicht verfügbar. Bitte versuchen Sie es später erneut.',
        invalid_request: 'Die Zahlungsdaten konnten nicht verarbeitet werden. Bitte laden Sie die Seite neu.',
        invalid_amount: 'Der Bestellbetrag stimmt nicht mit dem Warenkorb überein. Bitte laden Sie die Seite neu.',
        invalid_items: 'Der Warenkorb enthält ungültige Artikel. Bitte aktualisieren Sie die Seite.',
        order_mismatch: 'Die Bestellung konnte nicht eindeutig zugeordnet werden. Bitte starten Sie den Bezahlvorgang erneut.',
        brand_not_allowed: 'Bitte verwenden Sie eine Visa- oder Mastercard.',
        expired_card: 'Ihre Karte ist abgelaufen. Bitte prüfen Sie das Ablaufdatum.',
        incorrect_cvc: 'Der Sicherheitscode (CVC) ist nicht korrekt. Bitte prüfen Sie Ihre Eingabe.',
        card_declined: 'Ihre Bank hat die Kartenzahlung abgelehnt. Bitte kontaktieren Sie Ihre Bank oder verwenden Sie eine andere Karte.',
        processing_error: 'Der Zahlungsdienst Ihrer Bank konnte die Zahlung momentan nicht verarbeiten. Bitte kontaktieren Sie Ihre Bank oder versuchen Sie es später mit einer anderen Karte.',
        issuer_not_available: 'Die Verbindung zum Kartenanbieter Ihrer Bank ist momentan nicht verfügbar. Bitte versuchen Sie es später erneut.',
        insufficient_funds: 'Das Kartenlimit oder Guthaben reicht für diese Zahlung nicht aus.',
        authentication_failed: 'Die Sicherheitsbestätigung Ihrer Bank war nicht erfolgreich. Bitte versuchen Sie es erneut.',
        payment_intent_authentication_failure: 'Die Sicherheitsbestätigung Ihrer Bank war nicht erfolgreich. Bitte versuchen Sie es erneut.',
        requires_payment_method: 'Die Bank konnte diese Zahlung nicht bestätigen. Bitte versuchen Sie es mit einer anderen Karte.',
        resource_missing: 'Die Zahlungsdaten konnten nicht zugeordnet werden. Bitte kontaktieren Sie den Shop.',
        provider_error: 'Der Zahlungsdienst ist momentan nicht erreichbar. Bitte versuchen Sie es später erneut.',
        charge_not_paid: 'Stripe hat die Zahlung nicht bestätigt. Es wurde keine Bestellung als bezahlt markiert.'
      };
      return (reason && messages[reason]) || PAYMENT_FAILED_MESSAGE;
    };

    const fail = (reason?: string) => {
      setIsProcessing(false);
      setPaymentError(paymentErrorMessage(reason));
    };

    const stripe = stripeRef.current;
    const cardNumber = cardNumberRef.current;
    const { number, expiry, cvc } = cardState.current;
    // Client-side checks: complete & valid number, valid non-expired date, valid CVC, Visa/Mastercard only.
    if (!stripe || !cardNumber || !number || !expiry || !cvc || !ALLOWED_CARD_BRANDS.includes(cardBrand) || !form.cardHolder.trim()) {
      fail();
      return;
    }

    setIsProcessing(true);
    const generatedOrder = `SW-DE-${Math.floor(100000 + Math.random() * 900000)}`;

    try {
      const { paymentMethod, error } = await stripe.createPaymentMethod({
        type: 'card',
        card: cardNumber,
        billing_details: {
          name: form.cardHolder.trim(),
          email: form.email || undefined,
          phone: form.phone || undefined,
          address: { line1: form.street, postal_code: form.zip, city: form.city, country: form.country }
        }
      });
      if (error) {
        fail(error.code || error.decline_code);
        return;
      }
      if (!paymentMethod || !ALLOWED_CARD_BRANDS.includes(paymentMethod.card?.brand)) {
        fail('brand_not_allowed');
        return;
      }

      const post = (path: string, body: unknown) =>
        fetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(async (r) => ({
          ...(await r.json().catch(() => ({}))),
          httpStatus: r.status
        }));

      let result = await post('/api/payments/charge', {
        paymentMethodId: paymentMethod.id,
        orderNumber: generatedOrder,
        amountCents: Math.round(total * 100),
        items: checkoutItems.map((i) => ({
          name: i.product ? (lang === 'de' ? i.product.germanName : i.product.name) : i.isCustomKit ? 'Individueller Vereins-Trikotsatz' : i.dtfTransfer?.title || 'Artikel',
          size: i.size || '',
          color: i.color || '',
          quantity: i.quantity || 1,
          totalPrice: i.totalPrice || 0
        })),
        customer: { email: form.email, name: `${form.firstName} ${form.lastName}`.trim(), street: form.street, zip: form.zip, city: form.city, country: form.country, phone: form.phone }
      });

      // 3D Secure: let Stripe.js complete the issuer challenge, then verify the PaymentIntent on our server.
      if (result?.status === 'requires_action' && result.clientSecret) {
        const paymentIntentId = result.paymentIntentId;
        const action = await stripe.handleNextAction({ clientSecret: result.clientSecret });

        if (action.error) {
          // Never log the client secret. Keep the Stripe error details for diagnosis.
          console.error('Stripe 3D Secure authentication failed', {
            code: action.error.code,
            type: action.error.type,
            message: action.error.message
          });

          // Ask our server for Stripe's final PaymentIntent status and reason.
          const verification = await post('/api/payments/verify', { paymentIntentId, orderNumber: generatedOrder });
          if (verification?.ok === true && verification?.status === 'succeeded') {
            result = verification;
          } else {
            fail(verification?.reason || action.error.code || 'authentication_failed');
            return;
          }
        }

        if (action.paymentIntent && !['succeeded', 'processing'].includes(action.paymentIntent.status)) {
          console.error('Unexpected PaymentIntent status after 3D Secure', {
            status: action.paymentIntent.status
          });
        }

        // The server remains the authority: only a succeeded PaymentIntent is accepted.
        result = await post('/api/payments/verify', { paymentIntentId, orderNumber: generatedOrder });
      }

      // Only a provider-confirmed, server-verified payment counts as paid.
      if (result?.ok !== true || result.status !== 'succeeded' || !result.transactionId) {
        fail(result?.reason || (result?.httpStatus === 503 ? 'payments_unavailable' : undefined));
        return;
      }

      setOrderNumber(result.orderNumber || generatedOrder);
      setTransactionId(result.transactionId);
      setConfirmationEmailSent(result.confirmationEmailSent === true);
      setIsProcessing(false);
      setStep('success');

      confetti({
        particleCount: 100,
        spread: 80,
        origin: { y: 0.5 }
      });

      if (onClearCart) onClearCart();
      if (onSuccess) onSuccess();
    } catch (err) {
      console.error('Payment failed', err);
      fail();
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200">
        <div 
          id="checkout-modal"
          className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-100 relative my-8"
        >
          <button
            onClick={onClose}
            className="absolute top-5 right-5 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          {step === 'form' ? (
            <div>
              {/* Header */}
              <div className="flex items-center justify-between gap-4 mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black">
                    ⚽
                  </div>
                  <div>
                    <h3 className="text-xl font-black text-slate-900">
                      {lang === 'de' ? 'Sportwelt Express-Kasse' : 'Sportwelt Checkout'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {lang === 'de' ? 'Standardartikel: 4–8 Werktage · individuell bedruckte Artikel: 14–21 Werktage' : 'Standard items: 4–8 business days · custom printed items: 14–21 business days'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Security & Encryption Trust Banner (No private IBAN exposed to buyer) */}
              <div className="mb-5 p-3.5 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-slate-50 border border-emerald-200/80 flex items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="text-xs truncate">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-950">
                      <span>Sichere 256-Bit SSL-Verschlüsselung</span>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    </div>
                    <div className="text-[11px] text-emerald-800 font-medium truncate">
                      3D-Secure 2.0 &amp; zertifizierte Kartenzahlung
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-800 border border-slate-200 hover:border-emerald-200 font-bold text-[11px] flex items-center gap-1 shadow-2xs transition shrink-0 cursor-pointer"
                  title="Gateway-Status anzeigen"
                >
                  <Settings className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Gateway</span>
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Optional Club Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {lang === 'de' ? 'Vereinsname (Optional bei Vereinsbestellung)' : 'Club Name (Optional for football teams)'}
                  </label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={form.clubName}
                      onChange={(e) => setForm({ ...form, clubName: e.target.value })}
                      placeholder="z.B. SV Vorwärts 1919 e.V."
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Name fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Vorname *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.firstName}
                      onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                      placeholder="Michael"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Nachname *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.lastName}
                      onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                      placeholder="Schmidt"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Contact info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      E-Mail-Adresse für Bestellbestätigung *
                    </label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="bestellung@fussballverein.de"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Telefonnummer (optional)
                    </label>
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="0172 / 1234567"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Delivery address */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Straße &amp; Hausnummer *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.street}
                      onChange={(e) => setForm({ ...form, street: e.target.value })}
                      placeholder="Sportplatzweg 12"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      PLZ *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.zip}
                      onChange={(e) => setForm({ ...form, zip: e.target.value })}
                      placeholder="44137"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Stadt / Ort *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="Dortmund"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Lieferland *</label>
                  <select required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-1 focus:ring-emerald-500">
                    <option value="DE">Deutschland</option>
                    <option value="AT">Österreich</option><option value="BE">Belgien</option><option value="BG">Bulgarien</option><option value="HR">Kroatien</option><option value="CY">Zypern</option><option value="CZ">Tschechien</option><option value="DK">Dänemark</option><option value="EE">Estland</option><option value="FI">Finnland</option><option value="FR">Frankreich</option><option value="GR">Griechenland</option><option value="HU">Ungarn</option><option value="IE">Irland</option><option value="IT">Italien</option><option value="LV">Lettland</option><option value="LT">Litauen</option><option value="LU">Luxemburg</option><option value="MT">Malta</option><option value="NL">Niederlande</option><option value="PL">Polen</option><option value="PT">Portugal</option><option value="RO">Rumänien</option><option value="SK">Slowakei</option><option value="SI">Slowenien</option><option value="ES">Spanien</option><option value="SE">Schweden</option>
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">Versand: Deutschland 4,95 € (ab 50 € kostenlos), übrige EU-Länder 9,90 €.</p>
                </div>

                {/* Payment Method - Exclusively Credit Card */}
                <div className="pt-2">
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Zahlungsart
                    </label>
                    <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                      <Lock className="w-3 h-3 text-emerald-600" />
                      256-Bit SSL Verschlüsselt
                    </span>
                  </div>

                  {/* Single Credit Card Payment Option */}
                  <div className="p-4 rounded-2xl border-2 border-emerald-600 bg-emerald-50/50 text-slate-900 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                          <CreditCard className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-sm font-black block">Kreditkarte (SSL 256-Bit)</span>
                          <span className="text-[11px] text-slate-600">Visa • Mastercard</span>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-900 border border-emerald-300">
                        Sichere Zahlung
                      </span>
                    </div>

                    {/* Card inputs */}
                    <div className="space-y-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                          Karteninhaber *
                        </label>
                        <input
                          type="text"
                          required
                          value={form.cardHolder}
                          onChange={(e) => setForm({ ...form, cardHolder: e.target.value })}
                          placeholder="Max Mustermann"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-bold text-slate-700 uppercase">
                            Kartennummer *
                          </label>
                          <span className="text-[10px] text-emerald-700 font-bold bg-white px-2 py-0.5 rounded border border-emerald-200">
                            {brandLabel}
                          </span>
                        </div>
                        <div
                          ref={cardNumberMount}
                          style={{ minHeight: 34 }}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 font-mono tracking-wider focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                            Gültig bis (MM/YY) *
                          </label>
                          <div
                            ref={cardExpiryMount}
                            style={{ minHeight: 34 }}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 font-mono text-center focus:ring-1 focus:ring-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                            Sicherheitscode (CVC) *
                          </label>
                          <div
                            ref={cardCvcMount}
                            style={{ minHeight: 34 }}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 font-mono text-center focus:ring-1 focus:ring-emerald-500"
                          />
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-600 bg-white/80 p-2.5 rounded-xl border border-emerald-200/60 flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Ihre Kartendaten werden mit banküblicher 256-Bit SSL-Verschlüsselung und 3D-Secure 2.0 übertragen.</span>
                      </div>
                    </div>
                  </div>
                </div>

                {paymentError && (
                  <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{paymentError}</span>
                  </div>
                )}

                {/* Total & Submit */}
                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div>
                    <span className="text-xs text-slate-500">Gesamtbetrag (inkl. 19% MwSt.)</span>
                    <div className="text-2xl font-black text-slate-950">{total.toFixed(2)} €</div>
                  </div>

                  <button
                    type="submit"
                    disabled={isProcessing}
                    className={`w-full sm:w-auto px-8 py-3.5 rounded-xl font-black text-sm shadow-xl transition flex items-center justify-center gap-2 ${
                      !isProcessing
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                        : 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed select-none shadow-none'
                    }`}
                  >
                    {isProcessing ? (
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>
                      {isProcessing
                        ? 'Kartenzahlung wird autorisiert...'
                        : `Mit Kreditkarte (${total.toFixed(2)} €) bezahlen`}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* Order Confirmation Screen */
            <div className="py-8 text-center space-y-4 animate-in fade-in duration-300">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto text-3xl shadow-sm">
                🎉
              </div>
              <h3 className="text-2xl font-black text-slate-900">
                Vielen Dank für deine Bestellung bei Sportwelt!
              </h3>
              <div className="inline-block p-3 rounded-xl bg-slate-100 text-slate-800 font-mono text-sm font-bold">
                Bestellnummer: {orderNumber}
              </div>

              {/* Verified Payment Confirmation Badge (Professional customer-facing receipt) */}
              <div className="max-w-md mx-auto p-3.5 bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl text-left text-xs space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-emerald-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Kreditkartenzahlung erfolgreich autorisiert</span>
                </div>
                <div className="text-emerald-900 text-[11px] leading-relaxed">
                  Der Gesamtbetrag in Höhe von <strong>{total.toFixed(2)} €</strong> wurde erfolgreich über die gesicherte Verbindung verbucht.
                </div>
                <div className="p-2 bg-white/80 rounded-lg border border-emerald-200 text-[11px] text-slate-800 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Zahlungsart:</span>
                    <span className="font-semibold">Kreditkarte (SSL 256-Bit)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Transaktions-ID:</span>
                    <span className="font-mono font-bold text-emerald-800">{transactionId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Status:</span>
                    <span className="font-bold text-emerald-700">Bezahlt &amp; Bestätigt</span>
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                {confirmationEmailSent
                  ? <>Die Bestellbestätigung und dein Zahlungsbeleg als PDF wurden an <strong>{form.email}</strong> gesendet.</>
                  : <>Deine Zahlung wurde bestätigt. Die automatische E-Mail mit PDF-Zahlungsbeleg ist noch nicht verfügbar. Du kannst den Beleg über „Beleg drucken“ speichern oder ausdrucken.</>}
              </p>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl max-w-md mx-auto text-left text-xs text-slate-800 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5 text-slate-900">
                  <Truck className="w-4 h-4 text-emerald-600" />
                  <span>Lieferadresse:</span>
                </div>
                <div>{form.clubName && `${form.clubName} • `}{form.firstName} {form.lastName}</div>
                <div>{form.street}, {form.zip} {form.city} (Deutschland)</div>
                <div className="pt-1 text-[11px] text-slate-500 font-semibold">
                  Zahlungsart: Kreditkarte (SSL 256-Bit) • Status: Bezahlt
                </div>
              </div>

              <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Beleg drucken</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer"
                >
                  Zurück zum Shop
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Payment Settings / Linked Account Modal (Merchant view) */}
      <PaymentSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => {
          setIsSettingsOpen(false);
          setPaymentConfig(getPaymentConfig());
        }}
      />
    </>
  );
};
