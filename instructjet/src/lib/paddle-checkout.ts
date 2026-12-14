// src/lib/paddle-checkout.ts
//
// Starts a Paddle subscription checkout from the page the visitor is on.
// The overlay opens in place (Paddle.js is loaded globally by PaddleProvider),
// so nobody is sent to another plan's page. Only if Paddle.js is unavailable
// do we follow the checkout link, which opens on the plan's own page
// (/business-program or /pricing, see create-subscription).
'use client';

export type CheckoutPlan = 'business_program' | 'premium';

/** Returns an error message to show, or null when the checkout opened (or we navigated away). */
export async function startSubscriptionCheckout(plan: CheckoutPlan, opts: { loginNext: string }): Promise<string | null> {
  const fallbackError = 'Could not start checkout. Please try again.';
  let res: Response;
  try {
    res = await fetch('/api/paddle/create-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan }),
    });
  } catch {
    return 'Network error. Check your connection and try again.';
  }
  if (res.status === 401) {
    window.location.href = '/login?next=' + encodeURIComponent(opts.loginNext);
    return null;
  }
  const data = await res.json().catch(() => ({}));
  if (data.redirect) {
    window.location.href = data.redirect;
    return null;
  }
  if (!data.transaction_id && !data.checkout_url) return data.error || fallbackError;

  const paddle = (window as unknown as { Paddle?: { Checkout?: { open: (o: unknown) => void } } }).Paddle;
  if (paddle?.Checkout?.open && data.transaction_id) {
    try {
      (window as unknown as { __instructjetCheckoutNext?: string }).__instructjetCheckoutNext = data.success_url;
      paddle.Checkout.open({ transactionId: data.transaction_id, settings: { successUrl: data.success_url } });
      return null;
    } catch (e) {
      console.error('[checkout] Paddle overlay failed, following the checkout link', e);
    }
  }
  if (!data.checkout_url) return fallbackError;
  window.location.href = data.checkout_url;
  return null;
}
