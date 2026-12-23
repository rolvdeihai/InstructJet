'use client';

// Landing page: an animated walk through the InstructJet loop
// Create guide → Share → Check work → Team insights → Improve the SOP → (repeat).
// Each scene is a lightweight replica of the real screen (same look as the
// guide creator, worker chat, AI review, team insights and suggestion review),
// driven by timers. Example data is illustrative.

import { useState } from 'react';
import QRCode from 'react-qr-code';
import {
  typed,
  useAutoCarousel,
  useInView,
  usePrefersReducedMotion,
  useSceneSteps,
} from './useSceneTimeline';

const SCENES = [
  { key: 'create', icon: '📝', label: 'Create', title: 'Describe the task, and the AI writes the guide', body: 'Explain it like you would to a new hire. The AI asks what is missing, then writes a step-by-step SOP with a flowchart.' },
  { key: 'share', icon: '🔗', label: 'Share', title: 'Share one link with your team', body: 'A link or QR code, an understanding check, and daily reminders until everyone has done it. No accounts needed for your team.' },
  { key: 'check', icon: '✅', label: 'Check', title: 'The AI answers questions and checks the work', body: 'Workers ask the guide instead of interrupting you, then submit photos, documents or a video. The AI scores it against your SOP, with timestamps.' },
  { key: 'insights', icon: '📊', label: 'Insights', title: 'See where your team gets stuck', body: 'Every question and submission becomes a signal. You see which steps confuse people and how well the team understands the SOP.' },
  { key: 'improve', icon: '🔁', label: 'Improve', title: 'Approve a fix, and the SOP gets better', body: 'The AI proposes edits for the confusing steps. You review them like a document change and merge. Fewer questions next week.' },
] as const;

const DURATIONS = [11000, 8000, 11000, 9000, 9000];
const STEP_MS = 550;

export default function FlowSimulation() {
  const reduced = usePrefersReducedMotion();
  const [ref, inView] = useInView<HTMLDivElement>();
  const [hovered, setHovered] = useState(false);
  const paused = hovered || !inView || reduced;
  const { index, setIndex, progress } = useAutoCarousel(DURATIONS, paused);
  const step = useSceneSteps(index, STEP_MS, 18, inView, reduced);
  const scene = SCENES[index];

  return (
    <div ref={ref} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      {/* ─── Loop tabs ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
        {SCENES.map((s, i) => (
          <div key={s.key} className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={() => setIndex(i)}
              aria-current={i === index ? 'step' : undefined}
              className={`relative overflow-hidden rounded-full px-4 py-2 text-sm font-semibold transition ${
                i === index ? 'bg-primary-600 text-white shadow-md' : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:ring-primary-300'
              }`}
            >
              <span className="relative z-10">{s.icon} {i + 1}. {s.label}</span>
              {i === index && !reduced && (
                <span className="absolute inset-y-0 left-0 bg-white/20" style={{ width: `${progress * 100}%` }} />
              )}
            </button>
            {i < SCENES.length - 1 && <span className="hidden text-gray-300 sm:inline">→</span>}
          </div>
        ))}
        <span className="hidden text-xs font-medium text-primary-600 sm:inline">↺ repeat</span>
      </div>

      {/* ─── Scene ─────────────────────────────────────────────────── */}
      <div className="mt-8 grid items-center gap-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-600">Step {index + 1} of {SCENES.length}</p>
          <h3 className="mt-2 text-2xl font-bold text-gray-900">{scene.title}</h3>
          <p className="mt-3 text-gray-600">{scene.body}</p>
          <div className="mt-6 flex gap-2">
            <button onClick={() => setIndex(index - 1)} className="rounded-full border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50" aria-label="Previous step">
              ←
            </button>
            <button onClick={() => setIndex(index + 1)} className="rounded-full bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-black">
              {index === SCENES.length - 1 ? 'Back to the start ↺' : 'Next step →'}
            </button>
          </div>
          <p className="mt-4 text-xs text-gray-400">Example data. Hover to pause.</p>
        </div>

        <div className="lg:col-span-8">
          <AppFrame title={FRAME_TITLES[index]}>
            <div key={scene.key} className="h-full animate-[fadeIn_0.4s_ease-out]">
              {index === 0 && <CreateScene step={step} />}
              {index === 1 && <ShareScene step={step} />}
              {index === 2 && <CheckScene step={step} />}
              {index === 3 && <InsightsScene step={step} />}
              {index === 4 && <ImproveScene step={step} />}
            </div>
          </AppFrame>
        </div>
      </div>
    </div>
  );
}

const FRAME_TITLES = [
  'instructjet.com/create',
  'instructjet.com/guides/customer-refunds',
  'instructjet.com/guides/customer-refunds · worker view',
  'instructjet.com/guides/customer-refunds/insights',
  'instructjet.com/guides/customer-refunds/insights · review changes',
];

// ─── Shared bits ─────────────────────────────────────────────────────────

function AppFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl shadow-gray-200/70">
      <div className="flex items-center gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2.5">
        <span className="h-3 w-3 rounded-full bg-red-300" />
        <span className="h-3 w-3 rounded-full bg-amber-300" />
        <span className="h-3 w-3 rounded-full bg-green-300" />
        <span className="ml-3 truncate rounded-md bg-white px-3 py-0.5 text-xs text-gray-500 ring-1 ring-gray-200">{title}</span>
      </div>
      <div className="h-[420px] overflow-hidden p-4 sm:p-5">{children}</div>
    </div>
  );
}

function Reveal({ show, children, className = '' }: { show: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={`transition-all duration-500 ${show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'} ${className}`}>
      {children}
    </div>
  );
}

function Bubble({ from, children }: { from: 'user' | 'ai'; children: React.ReactNode }) {
  return (
    <div className={`flex ${from === 'user' ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed sm:text-sm ${from === 'user' ? 'bg-primary-600 text-white' : 'border border-gray-200 bg-white text-gray-800'}`}>
        {children}
      </div>
    </div>
  );
}

function Typing() {
  return (
    <div className="flex justify-start">
      <div className="flex gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2.5">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:120ms]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:240ms]" />
      </div>
    </div>
  );
}

// ─── 1. Create ───────────────────────────────────────────────────────────

const PROMPT = '@guide How cashiers handle a customer refund at the counter';
const GUIDE_STEPS = [
  'Ask for the receipt and check the purchase date (max. 14 days)',
  'Inspect the item: unused, with tags, not on the no-return list',
  'Refunds up to $50: process in the POS → Returns → Refund',
  'Over $50: call the shift manager before refunding',
];

function CreateScene({ step }: { step: number }) {
  return (
    <div className="grid h-full gap-4 sm:grid-cols-2">
      <div className="flex flex-col rounded-xl bg-gray-50 p-3">
        <div className="flex-1 space-y-2 overflow-hidden">
          {step >= 1 && <Bubble from="user">{typed(PROMPT, step, 1, 14) || ' '}</Bubble>}
          {step >= 5 && step < 6 && <Typing />}
          {step >= 6 && (
            <Bubble from="ai">Got it. Who can approve refunds, and is there an amount that needs a manager?</Bubble>
          )}
          {step >= 8 && <Bubble from="user">Cashiers up to $50. Above that, the shift manager.</Bubble>}
          {step >= 9 && step < 10 && <Typing />}
          {step >= 10 && <Bubble from="ai">✅ Guide generated. Review it on the right.</Bubble>}
        </div>
        <div className="mt-2 flex gap-1.5 text-[10px] text-gray-500">
          <span className="rounded bg-gray-200 px-1.5 py-0.5">@guide</span>
          <span className="rounded bg-gray-200 px-1.5 py-0.5">@revision</span>
          <span className="rounded bg-gray-200 px-1.5 py-0.5">🌐 web search</span>
        </div>
      </div>
      <div className="hidden overflow-hidden rounded-xl border border-gray-100 p-3 sm:block">
        {step < 10 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-gray-400">
            <div className="h-2 w-3/4 rounded bg-gray-100" />
            <div className="h-2 w-2/3 rounded bg-gray-100" />
            <div className="h-2 w-1/2 rounded bg-gray-100" />
            <span className="mt-2">Guide preview</span>
          </div>
        ) : (
          <div className="space-y-2 text-xs">
            <Reveal show={step >= 10}>
              <p className="font-bold text-gray-900">## Overview</p>
              <p className="text-gray-600">Refund customers quickly and correctly, without calling a manager for small amounts.</p>
            </Reveal>
            <Reveal show={step >= 11}>
              <p className="font-bold text-gray-900">## Step-by-Step Instructions</p>
              <ol className="mt-1 list-decimal space-y-1 pl-4 text-gray-600">
                {GUIDE_STEPS.map((s, i) => (
                  <li key={s} className={`transition-opacity duration-500 ${step >= 11 + i ? 'opacity-100' : 'opacity-0'}`}>{s}</li>
                ))}
              </ol>
            </Reveal>
            <Reveal show={step >= 15}>
              <p className="font-bold text-gray-900">## Flow</p>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                <span className="rounded border border-gray-300 px-1.5 py-0.5">Receipt?</span>→
                <span className="rounded border border-gray-300 px-1.5 py-0.5">Check item</span>→
                <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5">&gt; $50?</span>→
                <span className="rounded border border-green-300 bg-green-50 px-1.5 py-0.5">Refund</span>
              </div>
            </Reveal>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── 2. Share ────────────────────────────────────────────────────────────

const TEAM = ['Rina (cashier)', 'Budi (cashier)', 'Sari (shift lead)'];

function ShareScene({ step }: { step: number }) {
  return (
    <div className="grid h-full gap-4 sm:grid-cols-2">
      <div className="space-y-3">
        <div className="rounded-xl border border-gray-200 p-3">
          <p className="text-xs font-semibold text-gray-500">Share link</p>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="flex-1 truncate rounded-md bg-gray-50 px-2 py-1.5 text-xs text-gray-700 ring-1 ring-gray-200">
              instructjet.com/guides/customer-refunds
            </span>
            <span className={`rounded-md px-2.5 py-1.5 text-xs font-semibold text-white transition ${step >= 2 ? 'bg-green-600' : 'bg-primary-600'}`}>
              {step >= 2 ? 'Copied ✓' : 'Copy'}
            </span>
          </div>
        </div>
        <Reveal show={step >= 3} className="rounded-xl border border-gray-200 p-3">
          <p className="text-xs font-semibold text-gray-500">🧠 Understanding check</p>
          <ul className="mt-1.5 space-y-1 text-xs text-gray-700">
            <li>1. In your own words: when do you call the manager?</li>
            <li>2. A customer has no receipt. What do you do?</li>
          </ul>
        </Reveal>
        <Reveal show={step >= 5} className="rounded-xl border border-gray-200 p-3">
          <p className="text-xs font-semibold text-gray-500">🔔 Daily reminders until done</p>
          <ul className="mt-1.5 space-y-1">
            {TEAM.map((name, i) => (
              <li key={name} className="flex items-center justify-between text-xs">
                <span className="text-gray-700">{name}</span>
                <span className={`rounded-full px-2 py-0.5 transition ${step >= 7 + i * 2 ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                  {step >= 7 + i * 2 ? (i === 2 ? 'Submitted ✓' : 'Reminder sent 09:00') : 'Waiting'}
                </span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
      <div className="hidden flex-col items-center justify-center rounded-xl bg-gray-50 p-4 sm:flex">
        <Reveal show={step >= 1} className="rounded-xl bg-white p-3 shadow">
          <QRCode value="https://instructjet.com" size={120} />
        </Reveal>
        <p className="mt-3 text-center text-xs text-gray-500">Print it at the counter, or send the link on WhatsApp or Slack.</p>
        <p className="mt-1 text-center text-xs font-medium text-gray-700">No account needed for your team.</p>
      </div>
    </div>
  );
}

// ─── 3. Check ────────────────────────────────────────────────────────────

function CheckScene({ step }: { step: number }) {
  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden">
      <div className="flex items-center justify-between rounded-lg bg-green-50 px-3 py-1.5 text-xs ring-1 ring-green-200">
        <span className="font-medium text-gray-700">Guide budget remaining</span>
        <span className="font-semibold text-green-700">{step >= 4 ? '46,800' : '48,000'} tokens</span>
      </div>
      {step >= 1 && <Bubble from="user">A customer lost the receipt but paid by card. Can I still refund?</Bubble>}
      {step >= 2 && step < 3 && <Typing />}
      {step >= 3 && (
        <Bubble from="ai">
          Yes. Look the sale up by the card&apos;s last 4 digits in POS → Sales. If you can&apos;t find it, offer store credit and note it in the log.
        </Bubble>
      )}
      {step >= 5 && <Bubble from="user">🎬 Video submitted: refund-practice.mp4 (3:12)</Bubble>}
      {step >= 6 && step < 8 && (
        <div className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">⏳ The AI is watching the video…</div>
      )}
      {step >= 8 && (
        <Reveal show className="rounded-xl border border-gray-200 bg-white p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-800">AI evaluation</span>
            <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-700">Score: 82/100</span>
          </div>
          <ul className="mt-2 space-y-1 text-xs text-gray-700">
            <li className={step >= 9 ? 'opacity-100 transition-opacity' : 'opacity-0'}>✅ <b>[00:41]</b> Checks the purchase date on the receipt</li>
            <li className={step >= 10 ? 'opacity-100 transition-opacity' : 'opacity-0'}>✅ <b>[01:27]</b> Inspects tags and packaging</li>
            <li className={step >= 11 ? 'opacity-100 transition-opacity' : 'opacity-0'}>❌ <b>[02:05]</b> Refunds $65 without calling the manager (step 4)</li>
            <li className={step >= 12 ? 'opacity-100 transition-opacity' : 'opacity-0'}>💡 Say the amount out loud before confirming in the POS</li>
          </ul>
          <div className={`mt-2 flex justify-end gap-2 transition-opacity ${step >= 13 ? 'opacity-100' : 'opacity-0'}`}>
            <span className="rounded-md border border-gray-300 px-2 py-1 text-xs">Request changes</span>
            <span className={`rounded-md px-2 py-1 text-xs font-semibold text-white ${step >= 15 ? 'bg-green-700' : 'bg-green-600'}`}>
              {step >= 15 ? 'Approved ✓' : 'Approve'}
            </span>
          </div>
        </Reveal>
      )}
    </div>
  );
}

// ─── 4. Insights ─────────────────────────────────────────────────────────

const GAPS = [
  { topic: 'Refunds without a receipt', count: 7 },
  { topic: 'Card vs. cash refunds', count: 4 },
  { topic: 'When to call the manager', count: 3 },
];

function InsightsScene({ step }: { step: number }) {
  const score = Math.min(68, step * 8);
  return (
    <div className="grid h-full gap-4 sm:grid-cols-5">
      <div className="space-y-3 sm:col-span-2">
        <div className="rounded-xl border border-gray-200 p-3 text-center">
          <p className="text-xs font-semibold text-gray-500">Team comprehension</p>
          <div className="relative mx-auto mt-2 h-24 w-24">
            <svg viewBox="0 0 36 36" className="h-24 w-24 -rotate-90">
              <circle cx="18" cy="18" r="15.9" fill="none" stroke="#f3f4f6" strokeWidth="3.5" />
              <circle
                cx="18" cy="18" r="15.9" fill="none" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round"
                strokeDasharray={`${score} 100`} className="transition-all duration-500"
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-xl font-bold text-gray-900">{score}</span>
          </div>
          <p className="mt-1 text-xs text-gray-500">from 23 questions & 9 submissions</p>
        </div>
        <Reveal show={step >= 5} className="rounded-xl border border-gray-200 p-3 text-xs">
          <p className="font-semibold text-gray-500">Questions were…</p>
          <div className="mt-2 flex h-2.5 overflow-hidden rounded-full">
            <span className="bg-green-500" style={{ width: '45%' }} />
            <span className="bg-amber-400" style={{ width: '35%' }} />
            <span className="bg-red-400" style={{ width: '20%' }} />
          </div>
          <div className="mt-1.5 flex justify-between text-[10px] text-gray-500">
            <span>in the SOP</span><span>unclear</span><span>missing</span>
          </div>
        </Reveal>
      </div>
      <div className="space-y-3 sm:col-span-3">
        <Reveal show={step >= 3} className="rounded-xl border border-gray-200 p-3">
          <p className="text-xs font-semibold text-gray-500">Topics the team asks about</p>
          <ul className="mt-2 space-y-2">
            {GAPS.map((g, i) => (
              <li key={g.topic} className="text-xs">
                <div className="flex justify-between text-gray-700"><span>{g.topic}</span><span className="font-semibold">{g.count}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-gray-100">
                  <div className="h-full rounded-full bg-primary-500 transition-all duration-700" style={{ width: step >= 4 + i ? `${(g.count / 7) * 100}%` : '0%' }} />
                </div>
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal show={step >= 8} className="rounded-xl border-2 border-primary-200 bg-primary-50/50 p-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-gray-900">💡 Add a “No receipt” step</p>
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">High priority</span>
          </div>
          <p className="mt-1 text-xs text-gray-600">7 of 23 questions were about missing receipts. The SOP never says what to do.</p>
          <div className={`mt-2 flex justify-end transition-opacity ${step >= 10 ? 'opacity-100' : 'opacity-0'}`}>
            <span className="rounded-md bg-gray-900 px-2.5 py-1 text-xs font-semibold text-white">Approve suggestion</span>
          </div>
        </Reveal>
      </div>
    </div>
  );
}

// ─── 5. Improve ──────────────────────────────────────────────────────────

function ImproveScene({ step }: { step: number }) {
  const merged = step >= 8;
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="rounded-xl border border-gray-200">
        <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2">
          <span className="text-xs font-semibold text-gray-700">Review changes: 1 approved suggestion</span>
          <span className={`rounded-md px-2.5 py-1 text-xs font-semibold text-white transition ${merged ? 'bg-green-600' : 'bg-primary-600'}`}>
            {merged ? 'Merged ✓ (v2)' : 'Merge'}
          </span>
        </div>
        <div className="space-y-0.5 p-3 font-mono text-[11px] leading-relaxed">
          <p className="text-gray-500">  1. Ask for the receipt and check the purchase date</p>
          <p className={`rounded bg-green-50 px-1 text-green-800 transition-opacity ${step >= 2 ? 'opacity-100' : 'opacity-0'}`}>+    No receipt? Find the sale by card (last 4 digits) or phone number</p>
          <p className={`rounded bg-green-50 px-1 text-green-800 transition-opacity ${step >= 3 ? 'opacity-100' : 'opacity-0'}`}>+    Not found? Offer store credit and write it in the refund log</p>
          <p className="text-gray-500">  2. Inspect the item: unused, with tags</p>
          <p className={`rounded bg-red-50 px-1 text-red-700 line-through transition-opacity ${step >= 4 ? 'opacity-100' : 'opacity-0'}`}>-  4. Over $50: call the manager</p>
          <p className={`rounded bg-green-50 px-1 text-green-800 transition-opacity ${step >= 5 ? 'opacity-100' : 'opacity-0'}`}>+  4. Over $50: say the amount, then call the shift manager BEFORE pressing Refund</p>
        </div>
      </div>
      <Reveal show={step >= 10} className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: 'Questions about receipts', before: '7', after: '1' },
          { label: 'Team comprehension', before: '68', after: '89' },
          { label: 'Your time answering', before: '2h/wk', after: '20m' },
        ].map((m) => (
          <div key={m.label} className="rounded-xl bg-gray-50 p-3">
            <p className="text-[10px] font-medium text-gray-500">{m.label}</p>
            <p className="mt-1 text-sm">
              <span className="text-gray-400 line-through">{m.before}</span>{' '}
              <span className="text-lg font-bold text-green-600">{m.after}</span>
            </p>
          </div>
        ))}
      </Reveal>
      <Reveal show={step >= 13} className="text-center text-xs font-medium text-primary-700">
        ↺ Next week the loop runs again: new questions → new insights → a clearer SOP.
      </Reveal>
    </div>
  );
}
