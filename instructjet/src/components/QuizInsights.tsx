// components/QuizInsights.tsx
//
// Understanding-check results on the team insights page: which concepts the
// team misunderstands most (= the parts of the SOP communicated worst), what
// exactly they got wrong, and every member's answers.

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { GradedAnswer, QuestionStats } from '@/lib/quiz';

interface ResponseRow {
  id: string;
  worker_name: string;
  worker_email: string | null;
  answers: GradedAnswer[];
  overall_score: number;
  created_at: string;
}
interface QuizResults {
  quiz: { status: 'draft' | 'published'; published_at: string | null } | null;
  responses: ResponseRow[];
  questions: QuestionStats[];
  overall_score: number | null;
  members: number;
}

const VERDICTS = {
  understood: { label: 'Understood', icon: '✓', bar: 'bg-green-500', badge: 'bg-green-100 text-green-800' },
  partial: { label: 'Partly', icon: '!', bar: 'bg-amber-400', badge: 'bg-amber-100 text-amber-800' },
  misunderstood: { label: 'Misunderstood', icon: '✕', bar: 'bg-red-500', badge: 'bg-red-100 text-red-800' },
} as const;
type VerdictKey = keyof typeof VERDICTS;

function scoreBadge(score: number) {
  const v: VerdictKey = score >= 75 ? 'understood' : score >= 40 ? 'partial' : 'misunderstood';
  return VERDICTS[v];
}

// Stacked verdict split for one question; 2px surface gaps between segments.
function VerdictBar({ q }: { q: QuestionStats }) {
  const parts = (['understood', 'partial', 'misunderstood'] as const).filter(k => q[k] > 0);
  return (
    <div className="flex h-2.5 gap-[2px] rounded overflow-hidden bg-gray-100" role="img"
      aria-label={`${q.understood} understood, ${q.partial} partly, ${q.misunderstood} misunderstood`}>
      {parts.map(k => (
        <div
          key={k}
          className={`${VERDICTS[k].bar} hover:opacity-80`}
          style={{ width: `${(q[k] / q.responses) * 100}%` }}
          title={`${VERDICTS[k].label}: ${q[k]} of ${q.responses} (${Math.round((q[k] / q.responses) * 100)}%)`}
        />
      ))}
    </div>
  );
}

export default function QuizInsights({ guideId, guideSlug }: { guideId: string; guideSlug: string }) {
  const [data, setData] = useState<QuizResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openResponse, setOpenResponse] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/guides/${guideId}/quiz/responses`, { credentials: 'include' })
      .then(async res => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Failed to load quiz results');
        setData(json);
      })
      .catch(err => setError(err.message));
  }, [guideId]);

  useEffect(() => {
    if (data && window.location.hash === '#quiz') {
      document.getElementById('quiz')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [data]);

  if (error) return null;
  if (!data) return null;

  const { quiz, responses, questions } = data;
  const answered = questions.filter(q => q.responses > 0);
  const weakest = answered.filter(q => q.avg_score < 75);

  return (
    <div id="quiz" className="bg-white rounded-xl shadow-sm border border-gray-100 scroll-mt-24">
      <div className="p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-gray-900">🧠 Understanding check</h2>
            {quiz?.status === 'published' && <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800">✓ Live</span>}
            {quiz?.status === 'draft' && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Draft</span>}
          </div>
          <p className="text-sm text-gray-500 mt-0.5">
            Your team explains each concept in their own words and the AI checks it. Low scores point to parts of the guide that aren&apos;t getting through.
          </p>
        </div>
        <Link href={`/guides/${guideSlug}`} className="text-sm text-primary-600 hover:underline shrink-0">
          {quiz ? 'Edit questions →' : 'Create the check →'}
        </Link>
      </div>

      {!responses.length ? (
        <div className="p-8 text-center text-sm text-gray-500">
          {!quiz
            ? 'Open the guide to review the AI-drafted questions and publish them to your team.'
            : quiz.status === 'draft'
              ? 'The questions are still a draft. Publish them from the guide page so your team can answer.'
              : 'No answers yet. Team members see the check at the end of the shared guide.'}
        </div>
      ) : (
        <div className="p-5 space-y-6">
          {/* ─── Headline numbers ───────────────────────────────────────── */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <div className="text-2xl font-bold text-gray-900">{data.overall_score}<span className="text-base text-gray-400 font-normal">/100</span></div>
              <div className="text-sm text-gray-600">Average understanding</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-gray-900">{data.members}</div>
              <div className="text-sm text-gray-600">Members answered</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-gray-900">{weakest.length}<span className="text-base text-gray-400 font-normal">/{questions.length}</span></div>
              <div className="text-sm text-gray-600">Concepts needing work</div>
            </div>
          </div>

          {/* ─── Per concept, most misunderstood first ──────────────────── */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-medium text-gray-700">Concepts, most misunderstood first</h3>
              <div className="flex gap-3 text-xs text-gray-600">
                {(['understood', 'partial', 'misunderstood'] as const).map(k => (
                  <span key={k} className="inline-flex items-center gap-1">
                    <span className={`inline-block w-2.5 h-2.5 rounded-sm ${VERDICTS[k].bar}`} aria-hidden />
                    {VERDICTS[k].icon} {VERDICTS[k].label}
                  </span>
                ))}
              </div>
            </div>
            <ul className="space-y-4">
              {questions.map(q => {
                const badge = scoreBadge(q.avg_score);
                return (
                  <li key={q.question_id} className="border border-gray-100 rounded-lg p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-gray-900">{q.concept}</div>
                        <div className="text-xs text-gray-500 mt-0.5">{q.question}</div>
                      </div>
                      {q.responses > 0 ? (
                        <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full tabular-nums ${badge.badge}`}>
                          {badge.icon} {q.avg_score}/100
                        </span>
                      ) : (
                        <span className="shrink-0 text-xs text-gray-400">No answers</span>
                      )}
                    </div>
                    {q.responses > 0 && (
                      <div className="mt-3">
                        <VerdictBar q={q} />
                        <div className="text-xs text-gray-500 mt-1 tabular-nums">
                          {q.understood} understood · {q.partial} partly · {q.misunderstood} misunderstood
                        </div>
                      </div>
                    )}
                    {q.misconceptions.length > 0 && (
                      <div className="mt-3">
                        <div className="text-xs font-medium text-gray-700 mb-1">What they got wrong</div>
                        <ul className="space-y-1 text-sm text-gray-600">
                          {q.misconceptions.map((m, i) => (
                            <li key={i}>• {m.text} <span className="text-gray-400">— {m.member}</span></li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* ─── Every response ─────────────────────────────────────────── */}
          <div>
            <h3 className="text-sm font-medium text-gray-700 mb-2">Answers ({responses.length})</h3>
            <div className="border border-gray-100 rounded-lg divide-y divide-gray-100">
              {responses.map(r => {
                const badge = scoreBadge(r.overall_score);
                const isOpen = openResponse === r.id;
                return (
                  <div key={r.id}>
                    <button
                      onClick={() => setOpenResponse(isOpen ? null : r.id)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50"
                      aria-expanded={isOpen}
                    >
                      <span className="flex-1 min-w-0 text-sm text-gray-900 truncate">
                        {r.worker_name}{r.worker_email && <span className="text-gray-400"> · {r.worker_email}</span>}
                      </span>
                      <span className="text-xs text-gray-400 hidden sm:inline">{new Date(r.created_at).toLocaleString()}</span>
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full tabular-nums ${badge.badge}`}>{badge.icon} {r.overall_score}</span>
                      <span className="text-gray-400 text-xs">{isOpen ? '▲' : '▼'}</span>
                    </button>
                    {isOpen && (
                      <ol className="px-4 pb-4 space-y-3">
                        {r.answers.map((a, i) => {
                          const v = VERDICTS[a.verdict] || VERDICTS.misunderstood;
                          return (
                            <li key={a.question_id} className="bg-gray-50 rounded-lg p-3">
                              <div className="flex items-start justify-between gap-3">
                                <p className="text-xs font-medium text-gray-700">{i + 1}. {a.question}</p>
                                <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full ${v.badge}`}>{v.icon} {v.label} · {a.score}</span>
                              </div>
                              <p className="text-sm text-gray-800 mt-2 whitespace-pre-wrap">{a.answer || <span className="italic text-gray-400">No answer</span>}</p>
                              {a.misconception && <p className="text-xs text-red-700 mt-2">Misconception: {a.misconception}</p>}
                              {a.feedback && <p className="text-xs text-gray-500 mt-1">AI feedback to member: {a.feedback}</p>}
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
