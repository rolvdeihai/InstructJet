'use client';

// Landing page: "How clear are your instructions?" A short scenario quiz that
// scores the visitor's instruction-giving as a leader. Runs fully in the
// browser; nothing is stored or sent.

import { useMemo, useState } from 'react';
import Link from 'next/link';

type Skill = 'clarity' | 'verification' | 'loop';

interface Option { text: string; points: 0 | 1 | 2 | 3 }
interface Scenario { skill: Skill; situation: string; options: Option[]; why: string }

const SKILLS: Record<Skill, { label: string; tip: string }> = {
  clarity: {
    label: 'Clear instructions',
    tip: 'Write down the goal, the steps, the judgement calls and what "done" looks like. InstructJet turns a rough description into that guide for you.',
  },
  verification: {
    label: 'Checking understanding',
    tip: 'Ask people to explain it back, and check the work against the instructions, not your memory. InstructJet adds an understanding check and reviews submissions against the SOP.',
  },
  loop: {
    label: 'Feedback loop',
    tip: 'Treat repeated questions and mistakes as signals that the instructions need fixing. InstructJet collects them and proposes SOP edits for you to approve.',
  },
};

const SCENARIOS: Scenario[] = [
  {
    skill: 'clarity',
    situation: 'A new hire has to do the weekly stock count for the first time. What do you send them?',
    options: [
      { text: '“Please do the stock count by Friday.”', points: 0 },
      { text: 'A written checklist, a photo of a finished count sheet, and why the count matters', points: 3 },
      { text: 'Explain it in detail once, out loud, on their first day', points: 1 },
      { text: 'Nothing. It is faster if I do it myself this week', points: 0 },
    ],
    why: 'Spoken instructions fade fast, and the new hire won’t want to ask twice. A checklist plus an example of “done” lets them work without you.',
  },
  {
    skill: 'verification',
    situation: 'You just explained a new process to the team. How do you know they understood it?',
    options: [
      { text: 'I ask “Any questions?” and nobody has any', points: 0 },
      { text: 'I wait and see how the results look', points: 1 },
      { text: 'I ask each person to explain the key step back in their own words', points: 3 },
      { text: 'They would tell me if something was unclear', points: 0 },
    ],
    why: 'Silence after “any questions?” rarely means understanding. Explaining it back shows the gaps before they cost you rework.',
  },
  {
    skill: 'loop',
    situation: 'This month, three different people asked you the same question about the same task.',
    options: [
      { text: 'Answer it again. It only takes a minute', points: 0 },
      { text: 'Remind everyone to pay more attention', points: 0 },
      { text: 'Add the answer to the written process and tell the team where it is', points: 3 },
      { text: 'Hold a meeting to explain the whole task again', points: 1 },
    ],
    why: 'A question asked three times is a hole in the instructions, not in the people. Fixing it once saves every future answer.',
  },
  {
    skill: 'verification',
    situation: 'A team member hands in a report that misses the point of what you asked for.',
    options: [
      { text: 'Redo it myself tonight', points: 0 },
      { text: 'Ask what they understood the goal to be, then fix whichever part of my brief was unclear', points: 3 },
      { text: 'Send back a list of corrections, line by line', points: 1 },
      { text: 'Tell them it is not what I wanted and ask for a redo', points: 0 },
    ],
    why: 'Finding out where the understanding split shows you whether to fix the person or the brief, and usually it is the brief.',
  },
  {
    skill: 'clarity',
    situation: 'You are handing over a task you have done a hundred times. What makes the handover work?',
    options: [
      { text: '“You’ll figure it out. Ping me if stuck”', points: 0 },
      { text: 'Let them watch me do it once', points: 2 },
      { text: 'Write the steps including the judgement calls I make without thinking, and what good looks like', points: 3 },
      { text: 'Give them the deadline and the result I expect', points: 1 },
    ],
    why: 'Experts skip the steps they do on autopilot. Writing down the judgement calls is what makes a task truly hand-over-able.',
  },
  {
    skill: 'clarity',
    situation: 'Something urgent comes up just before you leave for two days. What do you send?',
    options: [
      { text: 'A quick voice note on the way out', points: 1 },
      { text: 'Goal, deadline, steps, who to ask, and what “done” looks like', points: 3 },
      { text: '“Call me if anything comes up”', points: 0 },
      { text: 'Wait until I am back', points: 1 },
    ],
    why: 'The five parts (goal, deadline, steps, contact, definition of done) answer nearly every question before it is asked.',
  },
  {
    skill: 'loop',
    situation: 'A process keeps failing at the same step, no matter who does it.',
    options: [
      { text: 'Find who keeps getting it wrong and talk to them', points: 0 },
      { text: 'Supervise that step more closely from now on', points: 1 },
      { text: 'Look at where people get confused, rewrite that step, and check whether errors drop', points: 3 },
      { text: 'Accept it. Some steps are just hard', points: 0 },
    ],
    why: 'When everyone fails at the same place, the instructions are the common factor. Rewrite, then measure.',
  },
  {
    skill: 'loop',
    situation: 'A remote team member delivers late, without warning you beforehand.',
    options: [
      { text: 'Give them a formal warning', points: 0 },
      { text: 'Take the important tasks back', points: 0 },
      { text: 'Post a reminder about deadlines in the group chat', points: 1 },
      { text: 'Add check-in points to the process so problems show up early', points: 3 },
    ],
    why: 'Problems that surface on the deadline are a missing feedback loop. Check-ins turn surprises into early fixes.',
  },
];

const TIERS = [
  { min: 85, title: 'The Multiplier', emoji: '🚀', body: 'Your team can run without you in the room. You give clear instructions, check understanding and keep improving the process. InstructJet helps you scale that to every task and every new hire.' },
  { min: 65, title: 'The Clear Communicator', emoji: '🎯', body: 'Your instructions mostly land. The gaps are in turning repeat questions and mistakes into better instructions, which is exactly the loop InstructJet automates.' },
  { min: 40, title: 'The Explainer', emoji: '🗣️', body: 'You explain a lot, often more than once. A lot of what you know is still in your head, so your team depends on you for answers. Writing it down once would give you hours back every week.' },
  { min: 0, title: 'The Firefighter', emoji: '🧯', body: 'You probably redo work and answer the same questions all day. It is not a people problem, it is an instructions problem, and it is the fastest one to fix.' },
];

export default function LeaderQuiz() {
  const [answers, setAnswers] = useState<(number | null)[]>(() => SCENARIOS.map(() => null));
  const [current, setCurrent] = useState(0);
  const [started, setStarted] = useState(false);
  const [copied, setCopied] = useState(false);
  const done = answers.every((a) => a !== null) && current >= SCENARIOS.length;

  const result = useMemo(() => {
    const total = SCENARIOS.reduce((sum, s, i) => sum + (answers[i] !== null ? s.options[answers[i]!].points : 0), 0);
    const score = Math.round((total / (SCENARIOS.length * 3)) * 100);
    const bySkill = (Object.keys(SKILLS) as Skill[]).map((skill) => {
      const items = SCENARIOS.map((s, i) => ({ s, i })).filter(({ s }) => s.skill === skill);
      const got = items.reduce((sum, { s, i }) => sum + (answers[i] !== null ? s.options[answers[i]!].points : 0), 0);
      return { skill, pct: Math.round((got / (items.length * 3)) * 100) };
    });
    const weakest = [...bySkill].sort((a, b) => a.pct - b.pct)[0];
    const tier = TIERS.find((t) => score >= t.min)!;
    return { score, bySkill, weakest, tier };
  }, [answers]);

  const choose = (optionIndex: number) => {
    if (answers[current] !== null) return;
    setAnswers((prev) => prev.map((a, i) => (i === current ? optionIndex : a)));
  };

  const restart = () => {
    setAnswers(SCENARIOS.map(() => null));
    setCurrent(0);
    setCopied(false);
  };

  const share = async () => {
    const text = `I scored ${result.score}/100 (“${result.tier.title}”) on the InstructJet leadership instructions challenge. How clear are your instructions? https://instructjet.com/#leader-challenge`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      /* clipboard blocked: ignore */
    }
  };

  if (!started) {
    return (
      <div className="rounded-3xl bg-white p-8 text-center shadow-xl ring-1 ring-gray-100 sm:p-12">
        <div className="text-5xl">🧭</div>
        <h3 className="mt-4 text-2xl font-bold text-gray-900">{SCENARIOS.length} real situations. 2 minutes. One honest score.</h3>
        <p className="mx-auto mt-3 max-w-xl text-gray-600">
          Pick what you would actually do, not what sounds best. You get a score out of 100, your leadership style, and the one habit that would save you the most time.
        </p>
        <button onClick={() => setStarted(true)} className="mt-6 rounded-full bg-primary-600 px-8 py-3 font-bold text-white shadow-lg transition hover:scale-105 hover:bg-primary-700">
          Start the challenge →
        </button>
        <p className="mt-3 text-xs text-gray-400">No sign-up. Your answers stay in your browser.</p>
      </div>
    );
  }

  if (done) {
    return (
      <div className="rounded-3xl bg-white p-6 shadow-xl ring-1 ring-gray-100 sm:p-10">
        <div className="grid gap-8 md:grid-cols-2 md:items-center">
          <div className="text-center md:text-left">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary-600">Your result</p>
            <div className="mt-2 flex items-baseline justify-center gap-2 md:justify-start">
              <span className="text-6xl font-extrabold text-gray-900">{result.score}</span>
              <span className="text-xl text-gray-400">/100</span>
            </div>
            <h3 className="mt-2 text-2xl font-bold text-gray-900">{result.tier.emoji} {result.tier.title}</h3>
            <p className="mt-3 text-gray-600">{result.tier.body}</p>
          </div>
          <div className="space-y-4">
            {result.bySkill.map(({ skill, pct }) => (
              <div key={skill}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium text-gray-700">{SKILLS[skill].label}</span>
                  <span className="font-semibold text-gray-900">{pct}%</span>
                </div>
                <div className="mt-1.5 h-2.5 rounded-full bg-gray-100">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ${pct >= 75 ? 'bg-green-500' : pct >= 45 ? 'bg-amber-400' : 'bg-red-400'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            ))}
            <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
              <p className="font-semibold">Your quickest win: {SKILLS[result.weakest.skill].label.toLowerCase()}</p>
              <p className="mt-1">{SKILLS[result.weakest.skill].tip}</p>
            </div>
          </div>
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3 border-t border-gray-100 pt-6">
          <Link href="/signup" className="rounded-full bg-primary-600 px-6 py-3 font-bold text-white hover:bg-primary-700">
            Fix it with your first guide, free →
          </Link>
          <button onClick={share} className="rounded-full border border-gray-300 px-5 py-3 font-semibold text-gray-700 hover:bg-gray-50">
            {copied ? 'Copied! Paste it to your team' : '📋 Copy my score to share'}
          </button>
          <button onClick={restart} className="px-3 py-3 text-sm font-medium text-gray-500 hover:text-gray-800">
            Retake
          </button>
        </div>
      </div>
    );
  }

  const scenario = SCENARIOS[current];
  const picked = answers[current];
  const best = Math.max(...scenario.options.map((o) => o.points));

  return (
    <div className="rounded-3xl bg-white p-6 shadow-xl ring-1 ring-gray-100 sm:p-10">
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-primary-600">Situation {current + 1} of {SCENARIOS.length}</span>
        <span className="text-gray-400">{SKILLS[scenario.skill].label}</span>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-gray-100">
        <div className="h-full rounded-full bg-primary-500 transition-all" style={{ width: `${(current / SCENARIOS.length) * 100}%` }} />
      </div>
      <h3 className="mt-6 text-xl font-bold text-gray-900 sm:text-2xl">{scenario.situation}</h3>
      <div className="mt-5 grid gap-3">
        {scenario.options.map((o, i) => {
          const isPicked = picked === i;
          const reveal = picked !== null;
          const tone = !reveal
            ? 'border-gray-200 hover:border-primary-300 hover:bg-primary-50/40'
            : o.points === best
              ? 'border-green-400 bg-green-50'
              : isPicked
                ? 'border-amber-400 bg-amber-50'
                : 'border-gray-100 opacity-60';
          return (
            <button
              key={o.text}
              onClick={() => choose(i)}
              disabled={reveal}
              className={`flex items-start gap-3 rounded-xl border-2 p-4 text-left transition ${tone}`}
            >
              <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${isPicked ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600'}`}>
                {String.fromCharCode(65 + i)}
              </span>
              <span className="text-gray-800">{o.text}</span>
              {reveal && o.points === best && <span className="ml-auto shrink-0 text-sm font-semibold text-green-700">Best</span>}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className="mt-5 flex flex-col gap-4 rounded-2xl bg-gray-50 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm text-gray-700">
            <span className="font-semibold">
              {scenario.options[picked].points === best ? '✅ Strong answer. ' : scenario.options[picked].points > 0 ? '🟡 Partly there. ' : '⚠️ Common, but costly. '}
            </span>
            {scenario.why}
          </p>
          <button
            onClick={() => setCurrent((c) => c + 1)}
            className="shrink-0 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-black"
          >
            {current === SCENARIOS.length - 1 ? 'See my score →' : 'Next situation →'}
          </button>
        </div>
      )}
    </div>
  );
}
