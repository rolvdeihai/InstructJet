'use client';

// Countdown to the end of this week's Guide Challenge (winners are picked
// every Sunday), plus a button that opens the challenge popup in the Navbar.

import { challengeDeadline, useCountdown } from './useSceneTimeline';

export function openChallengePopup() {
  window.dispatchEvent(new Event('instructjet:open-challenge'));
}

export function useChallengeCountdown() {
  return useCountdown(() => challengeDeadline());
}

/** "2d 05h 14m" style label; null until mounted (avoids hydration mismatch). */
export function ChallengeTimeLeft({ className = '' }: { className?: string }) {
  const left = useChallengeCountdown();
  if (!left) return <span className={className}>this week</span>;
  const label = left.days > 0
    ? `${left.days}d ${String(left.hours).padStart(2, '0')}h ${String(left.minutes).padStart(2, '0')}m`
    : `${left.hours}h ${String(left.minutes).padStart(2, '0')}m`;
  return <span className={`tabular-nums ${className}`}>{label}</span>;
}

export function CountdownBlocks() {
  const left = useChallengeCountdown();
  const parts = [
    { value: left?.days, label: 'days' },
    { value: left?.hours, label: 'hours' },
    { value: left?.minutes, label: 'minutes' },
  ];
  return (
    <div className="flex gap-3">
      {parts.map((p) => (
        <div key={p.label} className="w-20 rounded-2xl bg-white/10 py-3 text-center ring-1 ring-white/20">
          <div className="text-3xl font-extrabold tabular-nums text-white">{p.value === undefined ? '–' : String(p.value).padStart(2, '0')}</div>
          <div className="text-xs uppercase tracking-wider text-white/70">{p.label}</div>
        </div>
      ))}
    </div>
  );
}
