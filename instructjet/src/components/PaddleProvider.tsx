// app/components/PaddleProvider.tsx
'use client';
import { useEffect } from 'react';

// Where to go after a checkout completes, by the page it was opened on. Needed
// for checkouts Paddle.js opens by itself from a payment link (?_ptxn=…), which
// have no successUrl; overlays we open ourselves pass one (paddle-checkout.ts).
function afterCheckout(path: string) {
  if (path.startsWith('/business-program')) return '/business-support?welcome=1';
  if (path.startsWith('/pricing')) return '/pricing?subscription=success';
  return null;
}

export function PaddleProvider() {
  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
    script.onload = () => {
      (window as any).Paddle.Environment.set(process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT || 'sandbox');
      (window as any).Paddle.Initialize({
        token: process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN,
        eventCallback: (event: { name?: string }) => {
          if (event?.name !== 'checkout.completed') return;
          // Set by startSubscriptionCheckout for the overlay it opened (any page, any plan)
          const next = (window as any).__instructjetCheckoutNext || afterCheckout(window.location.pathname);
          // Let Paddle show its confirmation for a moment first
          if (next) setTimeout(() => (window.location.href = next), 2500);
        },
      });
    };
    document.body.appendChild(script);
  }, []);
  return null;
}
