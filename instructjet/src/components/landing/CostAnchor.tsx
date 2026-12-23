'use client';

// Landing page: what unclear instructions cost today, next to the usual
// alternatives and InstructJet. The visitor's own numbers drive the first
// card; competitor prices are public list prices (see SOURCE links).

import { useState } from 'react';
import Link from 'next/link';

const TRAINUAL_SOURCE = 'https://www.waybook.com/vs/trainual';

export default function CostAnchor() {
  const [hours, setHours] = useState(5);
  const [rate, setRate] = useState(25);
  const monthly = Math.round(hours * rate * 4.33);

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Doing nothing */}
      <div className="rounded-3xl border border-red-100 bg-red-50/60 p-6">
        <p className="text-sm font-semibold uppercase tracking-wider text-red-600">Doing nothing</p>
        <h3 className="mt-2 text-lg font-bold text-gray-900">Re-explaining and fixing work yourself</h3>
        <label className="mt-5 block text-sm text-gray-700">
          Hours a week you spend answering the same questions or redoing work: <b>{hours}h</b>
          <input type="range" min={1} max={20} value={hours} onChange={(e) => setHours(Number(e.target.value))} className="mt-2 w-full accent-red-500" />
        </label>
        <label className="mt-3 block text-sm text-gray-700">
          What an hour of your time is worth: <b>${rate}</b>
          <input type="range" min={5} max={150} step={5} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="mt-2 w-full accent-red-500" />
        </label>
        <p className="mt-5 text-4xl font-extrabold text-red-600">${monthly.toLocaleString()}<span className="text-base font-semibold text-red-400">/month</span></p>
        <p className="mt-1 text-sm text-gray-600">…and that is before the cost of the mistakes themselves.</p>
      </div>

      {/* Typical SOP software */}
      <div className="rounded-3xl border border-gray-200 bg-white p-6">
        <p className="text-sm font-semibold uppercase tracking-wider text-gray-500">Typical SOP software</p>
        <h3 className="mt-2 text-lg font-bold text-gray-900">Write and host SOPs yourself</h3>
        <p className="mt-5 text-4xl font-extrabold text-gray-900">
          ~$249<span className="text-base font-semibold text-gray-400">/month</span>
        </p>
        <p className="mt-1 text-sm text-gray-600">
          Trainual’s entry plan, as commonly listed (10 seats, billed annually).{' '}
          <a href={TRAINUAL_SOURCE} target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-900">Source</a>
        </p>
        <ul className="mt-5 space-y-2 text-sm text-gray-600">
          <li>✍️ You still write every SOP yourself</li>
          <li>🤷 It doesn’t check whether the work was done right</li>
          <li>🔇 It doesn’t tell you which steps confuse people</li>
        </ul>
      </div>

      {/* InstructJet */}
      <div className="relative rounded-3xl bg-gradient-to-br from-primary-600 to-primary-800 p-6 text-white shadow-xl">
        <span className="absolute -top-3 right-6 rounded-full bg-amber-300 px-3 py-1 text-xs font-bold text-gray-900">Best value</span>
        <p className="text-sm font-semibold uppercase tracking-wider text-primary-100">InstructJet Premium</p>
        <h3 className="mt-2 text-lg font-bold">AI writes, checks and improves the SOP</h3>
        <p className="mt-5 text-4xl font-extrabold">
          $19<span className="text-base font-semibold text-primary-100">/month</span>
        </p>
        <p className="mt-1 text-sm text-primary-100">1,000,000 tokens a month. Free plan available. Your team doesn’t need accounts.</p>
        <ul className="mt-5 space-y-2 text-sm">
          <li>🤖 The AI drafts the guide from your description</li>
          <li>✅ It reviews photos, documents and videos against it</li>
          <li>📊 It shows where the team gets stuck and proposes fixes</li>
        </ul>
        <Link href="/pricing" className="mt-6 inline-block rounded-full bg-white px-6 py-2.5 font-bold text-primary-700 hover:shadow-lg">
          See pricing →
        </Link>
      </div>
    </div>
  );
}
