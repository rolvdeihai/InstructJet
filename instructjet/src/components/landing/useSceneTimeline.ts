'use client';

// Small timing helpers for the animated product previews (landing page and
// Business Support page). No animation library: scenes advance on timers and
// reveal their parts with a step counter. Respects prefers-reduced-motion
// (everything shown at once, no auto-advance) and pauses while off screen.

import { useEffect, useRef, useState } from 'react';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/** True while the element is at least partly on screen. */
export function useInView<T extends Element>(): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, inView];
}

/**
 * Auto-advancing carousel. Each scene lasts `durations[i]` ms; `progress` is
 * 0..1 within the current scene. Advancing stops while `paused`.
 */
export function useAutoCarousel(durations: number[], paused: boolean) {
  const [index, setIndexState] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const count = durations.length;

  // Tick the clock; the scene change happens in a separate effect so state
  // updaters stay pure (React dev mode runs updaters twice).
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setElapsed((e) => e + 100), 100);
    return () => clearInterval(id);
  }, [paused]);

  useEffect(() => {
    if (elapsed >= durations[index]) {
      setIndexState((index + 1) % count);
      setElapsed(0);
    }
  }, [elapsed, index, durations, count]);

  const setIndex = (i: number) => {
    setIndexState(((i % count) + count) % count);
    setElapsed(0);
  };

  return { index, setIndex, progress: Math.min(1, elapsed / durations[index]) };
}

/**
 * Step counter for revealing a scene's parts: 0, 1, 2… every `stepMs` while
 * the scene is active, up to `maxSteps`. Resets when `resetKey` changes.
 * With reduced motion it jumps straight to `maxSteps`.
 */
export function useSceneSteps(resetKey: unknown, stepMs: number, maxSteps: number, running: boolean, reduced: boolean) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    setStep(reduced ? maxSteps : 0);
  }, [resetKey, reduced, maxSteps]);
  useEffect(() => {
    if (!running || reduced) return;
    const id = setInterval(() => setStep((s) => (s >= maxSteps ? s : s + 1)), stepMs);
    return () => clearInterval(id);
  }, [running, reduced, stepMs, maxSteps, resetKey]);
  return step;
}

/** Text that types itself out over `chars` steps of a step counter. */
export function typed(text: string, step: number, startStep: number, charsPerStep: number): string {
  if (step < startStep) return '';
  return text.slice(0, (step - startStep + 1) * charsPerStep);
}

/** Next Sunday 23:59:59 local time (today if it is Sunday): the weekly challenge closes then. */
export function challengeDeadline(now = new Date()): Date {
  const end = new Date(now);
  const daysToSunday = (7 - now.getDay()) % 7;
  end.setDate(now.getDate() + daysToSunday);
  end.setHours(23, 59, 59, 999);
  return end;
}

export function useCountdown(target: () => Date) {
  const [left, setLeft] = useState<number | null>(null);
  const targetRef = useRef(target);
  useEffect(() => {
    const update = () => setLeft(Math.max(0, targetRef.current().getTime() - Date.now()));
    update();
    const id = setInterval(update, 30_000);
    return () => clearInterval(id);
  }, []);
  if (left === null) return null;
  const minutes = Math.floor(left / 60_000);
  return { days: Math.floor(minutes / 1440), hours: Math.floor((minutes % 1440) / 60), minutes: minutes % 60 };
}
