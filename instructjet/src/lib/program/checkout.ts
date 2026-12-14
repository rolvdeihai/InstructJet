// src/lib/program/checkout.ts
//
// The Business Support Program price, read from Paddle so the pages never
// drift from what checkout charges. Server-only (uses PADDLE_API_KEY).
// Used by /business-program and, through /api/program/price, by /pricing.
import { PROGRAM_PRICE_ID, type ProgramCheckout } from './config';

// The English page always sells the $10/week subscription through Paddle, even
// to Indonesian visitors who switched to it. Rp150.000 / 3 months is only on
// the Indonesian page.
export const FALLBACK_CHECKOUT: ProgramCheckout = { priceLabel: '$10', intervalLabel: '/week', currency: 'USD', yearlyCost: 520 };

// Price shown on the page comes straight from Paddle so it never drifts
export async function getProgramCheckout(): Promise<ProgramCheckout> {
  const apiKey = process.env.PADDLE_API_KEY?.trim();
  const base = process.env.PADDLE_ENVIRONMENT === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
  if (!apiKey) return FALLBACK_CHECKOUT;
  try {
    const res = await fetch(`${base}/prices/${PROGRAM_PRICE_ID}`, {
      headers: { Authorization: `Bearer ${apiKey}`, 'Paddle-Version': '1' },
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error(`Paddle ${res.status}`);
    const price = (await res.json()).data;
    const currency: string = price.unit_price.currency_code;
    const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 });
    const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
    const amount = Number(price.unit_price.amount) / 10 ** digits;
    const cycle = price.billing_cycle;
    const intervalLabel = cycle
      ? cycle.frequency === 1
        ? `/${cycle.interval}`
        : ` every ${cycle.frequency} ${cycle.interval}s`
      : null;
    const perYear: Record<string, number> = { day: 365, week: 52, month: 12, year: 1 };
    const yearlyCost = cycle ? (amount * (perYear[cycle.interval] ?? 12)) / (cycle.frequency || 1) : amount;
    return { priceLabel: fmt.format(amount).replace(/\.00$/, ''), intervalLabel, currency, yearlyCost };
  } catch (e) {
    console.error('[program/checkout] Could not load program price from Paddle:', e);
    return FALLBACK_CHECKOUT;
  }
}
