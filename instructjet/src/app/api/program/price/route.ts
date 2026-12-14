// app/api/program/price/route.ts
//
// GET  the Business Support Program price from Paddle (for /pricing, a client page).
import { NextResponse } from 'next/server';
import { getProgramCheckout } from '@/lib/program/checkout';

export async function GET() {
  return NextResponse.json(await getProgramCheckout(), {
    headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
  });
}
