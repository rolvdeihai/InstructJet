'use client';

// Landing page: animated preview of the community side of InstructJet.
// Explore public guides → read one (and ask it questions) → list your own SOP
// for sale → a buyer contacts you. Each scene replicates the real screen
// (/explore, /guides/[slug], /sell, /listing/[id]). Example data is illustrative.

import { useState } from 'react';
import { typed, useAutoCarousel, useInView, usePrefersReducedMotion, useSceneSteps } from './useSceneTimeline';

const SCENES = [
  { key: 'explore', icon: '🔍', label: 'Explore', title: 'Browse guides other teams already wrote', body: 'Search the community library for SOPs and tutorials: opening a café, onboarding a sales rep, packing orders. Free public guides and premium ones for sale.' },
  { key: 'learn', icon: '📖', label: 'Learn', title: 'Read it, then ask it questions', body: 'Every public guide has steps, a flowchart and an AI assistant that answers from the guide, so you can learn a task without finding an expert.' },
  { key: 'sell', icon: '🏷️', label: 'List', title: 'List your own SOP for sale', body: 'Pick a private guide, write a short description and set your price. Listing costs 5,000 tokens and stays live for 7 days.' },
  { key: 'earn', icon: '💰', label: 'Earn', title: 'Buyers contact you directly', body: 'Your listing appears under “For Sale” in Explore. Buyers reach you with your contact details. You agree on the deal and keep the payment.' },
] as const;

const DURATIONS = [9000, 9000, 10000, 8500];
const STEP_MS = 550;

const FRAME_TITLES = [
  'instructjet.com/explore',
  'instructjet.com/guides/cafe-opening-checklist',
  'instructjet.com/sell',
  'instructjet.com/listing/wholesale-pricing-sop',
];

export default function ExploreEarnSimulation() {
  const reduced = usePrefersReducedMotion();
  const [ref, inView] = useInView<HTMLDivElement>();
  const [hovered, setHovered] = useState(false);
  const { index, setIndex, progress } = useAutoCarousel(DURATIONS, hovered || !inView || reduced);
  const step = useSceneSteps(index, STEP_MS, 18, inView, reduced);
  const scene = SCENES[index];

  return (
    <div ref={ref} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="grid items-center gap-8 lg:grid-cols-12">
        <div className="order-2 lg:order-1 lg:col-span-8">
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl shadow-gray-200/70">
            <div className="flex items-center gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2.5">
              <span className="h-3 w-3 rounded-full bg-red-300" />
              <span className="h-3 w-3 rounded-full bg-amber-300" />
              <span className="h-3 w-3 rounded-full bg-green-300" />
              <span className="ml-3 truncate rounded-md bg-white px-3 py-0.5 text-xs text-gray-500 ring-1 ring-gray-200">{FRAME_TITLES[index]}</span>
            </div>
            <div className="h-[420px] overflow-hidden bg-gray-50 p-4 sm:p-5">
              <div key={scene.key} className="h-full animate-[fadeIn_0.4s_ease-out]">
                {index === 0 && <ExploreScene step={step} />}
                {index === 1 && <LearnScene step={step} />}
                {index === 2 && <SellScene step={step} />}
                {index === 3 && <EarnScene step={step} />}
              </div>
            </div>
          </div>
        </div>

        <div className="order-1 lg:order-2 lg:col-span-4">
          <div className="flex flex-wrap gap-2">
            {SCENES.map((s, i) => (
              <button
                key={s.key}
                onClick={() => setIndex(i)}
                aria-current={i === index ? 'step' : undefined}
                className={`relative overflow-hidden rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                  i === index ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:ring-gray-400'
                }`}
              >
                <span className="relative z-10">{s.icon} {s.label}</span>
                {i === index && !reduced && <span className="absolute inset-y-0 left-0 bg-white/20" style={{ width: `${progress * 100}%` }} />}
              </button>
            ))}
          </div>
          <h3 className="mt-6 text-2xl font-bold text-gray-900">{scene.title}</h3>
          <p className="mt-3 text-gray-600">{scene.body}</p>
          <p className="mt-4 text-xs text-gray-400">Example data. Hover to pause.</p>
        </div>
      </div>
    </div>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────

function Reveal({ show, children, className = '' }: { show: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={`transition-all duration-500 ${show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'} ${className}`}>
      {children}
    </div>
  );
}

type Card = { kind: 'sale' | 'public'; title: string; desc: string; author: string; price?: number; match: boolean };

const CARDS: Card[] = [
  { kind: 'public', title: 'Café opening checklist', desc: 'Machines, cash float, display case and hygiene log before 7am.', author: 'Maya K.', match: true },
  { kind: 'sale', title: 'Coffee shop staff onboarding kit', desc: '5 SOPs for baristas: first week, recipes, closing, cash.', author: 'Andre P.', price: 19, match: true },
  { kind: 'public', title: 'Packing e-commerce orders', desc: 'Pick, check, pack and label without wrong shipments.', author: 'Lina S.', match: false },
  { kind: 'public', title: 'Coffee bean storage & rotation', desc: 'First in, first out, with roast-date labels.', author: 'Tomás R.', match: true },
  { kind: 'sale', title: 'Wholesale pricing for small bakeries', desc: 'Price a B2B order without losing margin.', author: 'Rina B.', price: 29, match: false },
  { kind: 'sale', title: 'Hiring your first sales rep', desc: 'Job post, interview script, 30-day plan.', author: 'Dimas H.', price: 15, match: false },
];

function GuideCard({ c, highlight = false }: { c: Card; highlight?: boolean }) {
  return (
    <div className={`flex h-full flex-col rounded-xl border bg-white p-3 shadow-sm transition ${highlight ? 'border-primary-300 ring-2 ring-primary-200' : 'border-gray-100'}`}>
      <div className="flex items-center justify-between">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${c.kind === 'sale' ? 'bg-yellow-100 text-yellow-800' : 'bg-blue-100 text-blue-800'}`}>
          {c.kind === 'sale' ? 'For Sale' : 'Public Guide'}
        </span>
        <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600">🇬🇧 EN</span>
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-bold text-gray-900">{c.title}</p>
      <p className="mt-1 line-clamp-2 text-[11px] text-gray-600">{c.desc}</p>
      {c.price && <p className="mt-1 text-sm font-bold text-primary-600">${c.price.toFixed(2)}</p>}
      <p className="mt-auto border-t border-gray-100 pt-2 text-[11px] text-gray-500">👤 {c.author}</p>
    </div>
  );
}

function ExploreScene({ step }: { step: number }) {
  // Search "coffee" → results narrow → highlight a guide → switch to the
  // "For Sale" tab (search cleared) to show the paid listings.
  const saleTab = step >= 11;
  const query = saleTab ? '' : typed('coffee', step, 2, 2);
  const filtered = step >= 5 && !saleTab;
  const cards = CARDS.filter((c) => (!filtered || c.match) && (!saleTab || c.kind === 'sale'));
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800">
          🔍 {query || <span className="text-gray-400">Search guides, authors, categories...</span>}
        </div>
        <div className="hidden rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-500 sm:block">All languages ▾</div>
      </div>
      <div className="flex gap-2 border-b border-gray-200 pb-2 text-xs font-medium">
        <span className={`rounded-full px-3 py-1 ${!saleTab ? 'bg-primary-600 text-white' : 'text-gray-600'}`}>🕒 Recent</span>
        <span className={`rounded-full px-3 py-1 transition ${saleTab ? 'bg-primary-600 text-white' : 'text-gray-600'}`}>🛍️ For Sale</span>
        <span className="rounded-full px-3 py-1 text-gray-600">📄 Public Guides</span>
        <span className="ml-auto self-center text-gray-500">{cards.length} loaded</span>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {cards.map((c) => (
          <div key={c.title} className="animate-[fadeIn_0.4s_ease-out]">
            <GuideCard c={c} highlight={!saleTab && filtered && step >= 8 && c.title === CARDS[0].title} />
          </div>
        ))}
      </div>
    </div>
  );
}

const STEPS = [
  'Turn on the espresso machine and grinder (15 min warm-up)',
  'Count the cash float: $150 in small notes',
  'Fill the display case; label everything with today’s date',
  'Check the fridge is 1–4°C and sign the hygiene log',
];

function LearnScene({ step }: { step: number }) {
  return (
    <div className="grid h-full gap-3 sm:grid-cols-5">
      <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm sm:col-span-3">
        <p className="text-[11px] text-gray-500">by Maya K. · Public guide</p>
        <p className="mt-1 text-lg font-bold text-gray-900">Café opening checklist</p>
        <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-gray-500">Step-by-step</p>
        <ol className="mt-2 space-y-2">
          {STEPS.map((s, i) => (
            <li key={s} className={`flex gap-2 text-xs text-gray-700 transition-opacity duration-500 ${step >= 1 + i ? 'opacity-100' : 'opacity-0'}`}>
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[10px] font-bold text-primary-700">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <Reveal show={step >= 5} className="mt-3 flex items-center gap-1.5 text-[11px] text-gray-500">
          {['Arrive', 'Machines', 'Cash', 'Display', 'Fridge', 'Open'].map((n, i) => (
            <span key={n} className="flex items-center gap-1.5">
              <span className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5">{n}</span>
              {i < 5 && <span className="text-gray-300">→</span>}
            </span>
          ))}
        </Reveal>
      </div>
      <div className="flex flex-col gap-2 rounded-xl border border-gray-100 bg-white p-3 shadow-sm sm:col-span-2">
        <p className="text-xs font-semibold text-gray-900">💬 Ask this guide</p>
        <Reveal show={step >= 6} className="ml-auto max-w-[90%] rounded-lg bg-primary-600 px-3 py-2 text-xs text-white">
          {typed('What if the fridge shows 6°C?', step, 6, 8)}
        </Reveal>
        <Reveal show={step >= 10} className="max-w-[95%] rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-800">
          Step 4: don&apos;t open the display yet. Move dairy to the backup fridge, write the reading in the log and tell the shift lead.
        </Reveal>
        <Reveal show={step >= 13} className="mt-auto rounded-lg bg-green-50 px-3 py-2 text-[11px] text-green-800">
          ✓ Learned in 3 minutes, without calling anyone
        </Reveal>
      </div>
    </div>
  );
}

function Field({ label, value, placeholder }: { label: string; value: string; placeholder: string }) {
  return (
    <div>
      <p className="text-[11px] font-medium text-gray-700">{label}</p>
      <p className="mt-0.5 min-h-[30px] rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-gray-800">
        {value || <span className="text-gray-400">{placeholder}</span>}
      </p>
    </div>
  );
}

function SellScene({ step }: { step: number }) {
  const listed = step >= 13;
  return (
    <div className="grid h-full gap-3 sm:grid-cols-5">
      <div className="space-y-2 rounded-xl border border-gray-100 bg-white p-4 shadow-sm sm:col-span-3">
        <p className="text-base font-bold text-gray-900">Sell a Guide</p>
        <p className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-800">
          List your <b>private</b> guide for sale. A one-time fee of <b>5,000 tokens</b>. The listing is active for 7 days.
        </p>
        <Field label="Select Private Guide" value={step >= 1 ? 'Wholesale pricing for small bakeries' : ''} placeholder="Choose a guide…" />
        <Field label="Description" value={typed('Price a B2B order in 10 minutes without losing margin. Includes a calculator sheet.', step, 2, 22)} placeholder="Describe what your guide offers..." />
        <div className="grid grid-cols-2 gap-2">
          <Field label="Category" value={step >= 7 ? 'Food & Beverage' : ''} placeholder="e.g., Cooking, Tech" />
          <Field label="Price (in USD)" value={step >= 9 ? '29.00' : ''} placeholder="0.00" />
        </div>
        <Field label="Contact Info (email or phone)" value={step >= 10 ? 'rina@bakery.example' : ''} placeholder="Email or phone number" />
        <div className={`rounded-lg py-2 text-center text-xs font-semibold text-white transition ${listed ? 'bg-green-600' : 'bg-primary-600'}`}>
          {listed ? '✓ Listed for 7 days' : 'List for sale (5,000 tokens)'}
        </div>
      </div>
      <div className="flex flex-col justify-center gap-2 sm:col-span-2">
        <Reveal show={listed}>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">Now live in Explore → For Sale</p>
          <GuideCard c={CARDS[4]} highlight />
        </Reveal>
      </div>
    </div>
  );
}

function EarnScene({ step }: { step: number }) {
  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-gradient-to-r from-primary-600 to-primary-800 p-4 text-white">
        <p className="text-[11px] text-white/70">For Sale · Food &amp; Beverage</p>
        <p className="text-lg font-bold">Wholesale pricing for small bakeries</p>
        <p className="text-xs text-white/80">by Rina B.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm sm:col-span-3">
          <p className="text-sm font-bold text-gray-900">Description</p>
          <p className="mt-1 text-xs text-gray-600">Price a B2B order in 10 minutes without losing margin. Includes a calculator sheet.</p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-white p-4 text-center shadow-sm sm:col-span-2">
          <p className="text-2xl font-extrabold text-primary-600">$29.00</p>
          <div className={`mt-2 rounded-lg py-2 text-xs font-semibold text-white transition ${step >= 3 ? 'bg-primary-800' : 'bg-primary-600'}`}>Buy / Contact Seller</div>
          <Reveal show={step >= 4} className="mt-2 text-[11px] text-gray-600">
            <b>Contact:</b> rina@bakery.example
          </Reveal>
        </div>
      </div>
      <Reveal show={step >= 7} className="rounded-xl border-l-4 border-green-500 bg-white p-3 shadow-sm">
        <p className="text-[11px] text-gray-500">📧 New email · from a buyer</p>
        <p className="text-sm font-semibold text-gray-900">“Hi Rina, I&apos;d like your wholesale pricing SOP for my bakery.”</p>
      </Reveal>
      <Reveal show={step >= 11} className="flex items-center justify-between rounded-xl bg-green-50 px-4 py-3">
        <p className="text-sm font-semibold text-green-800">💰 Sold: you keep the $29</p>
        <p className="text-[11px] text-green-700">Your SOP is now earning for you</p>
      </Reveal>
    </div>
  );
}
