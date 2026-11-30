// components/GuideQuiz.tsx
//
// "Understanding check" (Feynman-style questions) for a guide.
// - QuizQuestionsEditor: edits a list of questions (guide creator step 2 and
//   the Edit page).
// - GuideQuiz (default): the test shown below a shared guide. Team members
//   explain each concept in their own words and the AI checks it. The owner
//   sees the same test as a preview (answers are not saved).
// - GuideQuizManager: owner tools on the Edit page (edit, regenerate,
//   publish/unpublish, link to responses).

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

export interface OwnerQuestion {
  id: string;
  concept: string;
  section: string | null;
  question: string;
  expected_points: string[];
}
interface PublicQuestion { id: string; concept: string; question: string }
interface Result {
  question_id: string;
  concept: string;
  score: number;
  verdict: 'understood' | 'partial' | 'misunderstood';
  feedback: string;
}

/** Keep in sync with QUIZ_GENERATE_COST / QUIZ_GRADE_COST in lib/quiz.ts. */
export const QUIZ_GENERATE_COST = 2000;
export const QUIZ_GRADE_COST = 1000;
const MAX_QUESTIONS = 6;

const VERDICT_STYLES: Record<Result['verdict'], { label: string; icon: string; className: string }> = {
  understood: { label: 'Understood', icon: '✓', className: 'bg-green-100 text-green-800' },
  partial: { label: 'Partly there', icon: '!', className: 'bg-amber-100 text-amber-800' },
  misunderstood: { label: 'Revisit this', icon: '✕', className: 'bg-red-100 text-red-800' },
};

async function readJson(res: Response): Promise<any> {
  try { return await res.json(); } catch { return { error: `Request failed (${res.status})` }; }
}

/** Trims answer hints and drops empty questions before saving. */
export function cleanQuestions(questions: OwnerQuestion[]): OwnerQuestion[] {
  return questions
    .map(q => ({ ...q, expected_points: q.expected_points.map(p => p.trim()).filter(Boolean) }))
    .filter(q => q.question.trim());
}

// ─── Shared: question list editor ────────────────────────────────────────────
export function QuizQuestionsEditor({
  questions,
  onChange,
}: {
  questions: OwnerQuestion[];
  onChange: (q: OwnerQuestion[]) => void;
}) {
  const update = (idx: number, patch: Partial<OwnerQuestion>) =>
    onChange(questions.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  const addQuestion = () =>
    onChange([...questions, { id: Math.random().toString(36).slice(2, 10), concept: '', section: null, question: '', expected_points: [] }]);

  return (
    <>
      {!questions.length && <p className="text-sm text-gray-500 mb-4">No questions yet.</p>}
      <ol className="space-y-4">
        {questions.map((q, idx) => (
          <li key={q.id} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
            <div className="flex items-center justify-between gap-2 mb-2">
              <input
                value={q.concept}
                onChange={e => update(idx, { concept: e.target.value })}
                placeholder="Concept (e.g. Refund approval)"
                className="flex-1 text-xs font-semibold uppercase tracking-wide text-gray-600 bg-transparent border-0 border-b border-dashed border-gray-300 focus:ring-0 focus:border-primary-500 px-0"
              />
              <button type="button" onClick={() => onChange(questions.filter((_, i) => i !== idx))} className="text-xs text-red-600 hover:underline">
                Remove
              </button>
            </div>
            <label className="block text-xs text-gray-500 mb-1">Question {idx + 1}</label>
            <textarea
              value={q.question}
              onChange={e => update(idx, { question: e.target.value })}
              rows={2}
              className="w-full text-sm border border-gray-300 rounded-lg p-2 focus:ring-primary-500 focus:border-primary-500"
            />
            <label className="block text-xs text-gray-500 mt-3 mb-1">
              What a good answer covers <span className="text-gray-400">(one per line, hidden from the team, used by the AI to check answers)</span>
            </label>
            <textarea
              value={q.expected_points.join('\n')}
              onChange={e => update(idx, { expected_points: e.target.value.split('\n') })}
              rows={Math.max(2, q.expected_points.length)}
              className="w-full text-sm border border-gray-300 rounded-lg p-2 bg-white focus:ring-primary-500 focus:border-primary-500"
            />
          </li>
        ))}
      </ol>
      {questions.length < MAX_QUESTIONS && (
        <button type="button" onClick={addQuestion} className="mt-4 px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">
          + Add question
        </button>
      )}
    </>
  );
}

// ─── Guide page: the test only ───────────────────────────────────────────────
export default function GuideQuiz({ guideId }: { guideId: string }) {
  const [loading, setLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [responses, setResponses] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch(`/api/guides/${guideId}/quiz`, { credentials: 'include' });
      const data = await readJson(res);
      if (cancelled) return;
      setLoading(false);
      if (!res.ok || data.quiz?.status !== 'published') return;
      setIsOwner(!!data.isOwner);
      setResponses(data.responses || 0);
      setQuestions((data.quiz.questions || []).map(({ id, concept, question }: PublicQuestion) => ({ id, concept, question })));
    })();
    return () => { cancelled = true; };
  }, [guideId]);

  if (loading || !questions.length) return null;
  return (
    <section className="mt-10 pt-8 border-t border-gray-200 not-prose">
      {isOwner && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 p-3 rounded-lg bg-blue-50 text-sm text-blue-900">
          <span>You're the owner: this is what your team sees. Your own answers are not saved.</span>
          {responses > 0 && (
            <Link href={`/insights/${guideId}#quiz`} className="font-medium text-primary-600 hover:underline">
              View {responses} response{responses > 1 ? 's' : ''} →
            </Link>
          )}
        </div>
      )}
      <MemberQuiz guideId={guideId} questions={questions} isOwner={isOwner} />
    </section>
  );
}

// ─── Edit page: owner tools ──────────────────────────────────────────────────
export function GuideQuizManager({ guideId }: { guideId: string }) {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'draft' | 'published' | null>(null);
  const [saved, setSaved] = useState<OwnerQuestion[]>([]);
  const [draft, setDraft] = useState<OwnerQuestion[]>([]);
  const [responses, setResponses] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | 'save' | 'publish' | 'unpublish' | 'generate'>(null);
  const dirty = JSON.stringify(cleanQuestions(draft)) !== JSON.stringify(saved);

  const apply = (quiz: any) => {
    setStatus(quiz?.status || null);
    setSaved(quiz?.questions || []);
    setDraft(quiz?.questions || []);
  };

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/guides/${guideId}/quiz`, { credentials: 'include' });
    const data = await readJson(res);
    setLoading(false);
    if (!res.ok) { setError(data.error || 'Could not load the understanding check'); return; }
    apply(data.quiz);
    setResponses(data.responses || 0);
  }, [guideId]);

  useEffect(() => { load(); }, [load]);

  const save = async (nextStatus?: 'draft' | 'published') => {
    setBusy(nextStatus === 'published' ? 'publish' : nextStatus === 'draft' ? 'unpublish' : 'save');
    setError(null);
    const res = await fetch(`/api/guides/${guideId}/quiz`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: cleanQuestions(draft), ...(nextStatus ? { status: nextStatus } : {}) }),
    });
    const data = await readJson(res);
    setBusy(null);
    if (!res.ok) { setError(data.error || 'Could not save'); return; }
    apply(data.quiz);
  };

  const generate = async () => {
    if (status === 'published' && !window.confirm('Replace the published questions with a new AI draft? Your team will not see the check until you publish again.')) return;
    setBusy('generate');
    setError(null);
    const res = await fetch(`/api/guides/${guideId}/quiz`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: status ? 'regenerate' : 'generate' }),
    });
    const data = await readJson(res);
    setBusy(null);
    if (!res.ok) { setError(data.error || 'Could not generate questions'); return; }
    apply(data.quiz);
  };

  if (loading) return null;
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-semibold text-gray-900">🧠 Understanding check</h3>
            {status === 'published' ? (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-green-100 text-green-800">✓ Live for your team</span>
            ) : status === 'draft' ? (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-amber-100 text-amber-800">Draft, not shown on the guide</span>
            ) : null}
          </div>
          <p className="text-sm text-gray-600 mt-1 max-w-2xl">
            Your team explains each idea in their own words and the AI checks their understanding.
            Each check costs {QUIZ_GRADE_COST.toLocaleString()} tokens from your balance and this guide's worker budget.
          </p>
        </div>
        {responses > 0 && (
          <Link href={`/insights/${guideId}#quiz`} className="text-sm text-primary-600 hover:underline font-medium">
            View {responses} response{responses > 1 ? 's' : ''} →
          </Link>
        )}
      </div>

      {error && <div className="mb-4 p-3 rounded-lg bg-red-50 text-sm text-red-800">{error}</div>}

      {!status ? (
        <button type="button" onClick={generate} disabled={!!busy} className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
          {busy === 'generate' ? 'Drafting questions…' : `Draft questions with AI (${QUIZ_GENERATE_COST.toLocaleString()} tokens)`}
        </button>
      ) : (
        <>
          <QuizQuestionsEditor questions={draft} onChange={setDraft} />
          <div className="flex flex-wrap items-center gap-2 mt-4">
            <button type="button" onClick={generate} disabled={!!busy} className="px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50">
              {busy === 'generate' ? 'Generating…' : `↻ Regenerate (${QUIZ_GENERATE_COST.toLocaleString()} tokens)`}
            </button>
            <div className="flex-1" />
            {status === 'published' ? (
              <>
                <button type="button" onClick={() => save('draft')} disabled={!!busy} className="px-3 py-2 text-sm text-gray-700 hover:text-gray-900 disabled:opacity-50">
                  {busy === 'unpublish' ? 'Unpublishing…' : 'Unpublish'}
                </button>
                <button type="button" onClick={() => save()} disabled={!!busy || !dirty} className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
                  {busy === 'save' ? 'Saving…' : 'Save questions'}
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => save()} disabled={!!busy || !dirty} className="px-3 py-2 text-sm text-gray-700 hover:text-gray-900 disabled:opacity-50">
                  {busy === 'save' ? 'Saving…' : 'Save draft'}
                </button>
                <button type="button" onClick={() => save('published')} disabled={!!busy || !cleanQuestions(draft).length} className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
                  {busy === 'publish' ? 'Publishing…' : 'Publish to team'}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Team member: answer + feedback ──────────────────────────────────────────
function MemberQuiz({ guideId, questions, isOwner }: { guideId: string; questions: PublicQuestion[]; isOwner: boolean }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<{ items: Result[]; overall: number } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setName(params.get('name') || localStorage.getItem(`worker_name_${guideId}`) || '');
    setEmail(params.get('email') || localStorage.getItem(`worker_email_${guideId}`) || '');
  }, [guideId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const res = await fetch(`/api/guides/${guideId}/quiz/responses`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        email,
        answers,
        sessionId: localStorage.getItem(`worker_session_${guideId}`),
      }),
    });
    const data = await readJson(res);
    setSubmitting(false);
    if (!res.ok) { setError(data.error || 'Something went wrong'); return; }
    localStorage.setItem(`worker_name_${guideId}`, name);
    if (email) localStorage.setItem(`worker_email_${guideId}`, email);
    setResults({ items: data.results, overall: data.overall_score });
  };

  if (results) {
    const byId = Object.fromEntries(results.items.map(r => [r.question_id, r]));
    return (
      <div>
        <h2 className="text-xl font-semibold text-gray-900">🧠 Your understanding check</h2>
        <p className="text-sm text-gray-600 mt-1 mb-5">
          Overall: <span className="font-semibold text-gray-900">{results.overall}/100</span>. Here's what the AI noticed in your explanations.
        </p>
        <ol className="space-y-4">
          {questions.map((q, idx) => {
            const r = byId[q.id];
            if (!r) return null;
            const v = VERDICT_STYLES[r.verdict];
            return (
              <li key={q.id} className="border border-gray-200 rounded-lg p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-gray-900">{idx + 1}. {q.question}</p>
                  <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded ${v.className}`}>{v.icon} {v.label}</span>
                </div>
                <p className="text-sm text-gray-500 mt-2 whitespace-pre-wrap italic">“{answers[q.id]?.trim() || 'No answer'}”</p>
                {r.feedback && <p className="text-sm text-gray-700 mt-2">{r.feedback}</p>}
              </li>
            );
          })}
        </ol>
        <button onClick={() => setResults(null)} className="mt-4 text-sm text-primary-600 hover:underline">
          Revise my answers
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit}>
      <h2 className="text-xl font-semibold text-gray-900">🧠 Check your understanding</h2>
      <p className="text-sm text-gray-600 mt-1 mb-5">
        Explain each idea in your own words, as if you were teaching a new teammate. No need to copy the guide. Plain, simple answers are best.
      </p>
      <ol className="space-y-5">
        {questions.map((q, idx) => (
          <li key={q.id}>
            <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">{q.concept}</div>
            <label htmlFor={`quiz-${q.id}`} className="block text-sm font-medium text-gray-900 mb-2">{idx + 1}. {q.question}</label>
            <textarea
              id={`quiz-${q.id}`}
              value={answers[q.id] || ''}
              onChange={e => setAnswers(a => ({ ...a, [q.id]: e.target.value }))}
              rows={3}
              maxLength={2000}
              placeholder="In my own words…"
              className="w-full text-sm border border-gray-300 rounded-lg p-3 focus:ring-primary-500 focus:border-primary-500"
            />
          </li>
        ))}
      </ol>
      <div className="grid sm:grid-cols-2 gap-3 mt-5">
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          required
          placeholder="Your name"
          className="text-sm border border-gray-300 rounded-lg p-2.5 focus:ring-primary-500 focus:border-primary-500"
        />
        <input
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="Email (optional)"
          className="text-sm border border-gray-300 rounded-lg p-2.5 focus:ring-primary-500 focus:border-primary-500"
        />
      </div>
      {error && <div className="mt-3 p-3 rounded-lg bg-red-50 text-sm text-red-800">{error}</div>}
      <button
        type="submit"
        disabled={submitting || !name.trim() || !Object.values(answers).some(a => a.trim())}
        className="mt-4 px-5 py-2.5 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
      >
        {submitting ? 'Checking your answers…' : 'Check my understanding'}
      </button>
      {isOwner && (
        <p className="mt-2 text-xs text-gray-500">Trying it yourself uses {QUIZ_GRADE_COST.toLocaleString()} of your tokens.</p>
      )}
    </form>
  );
}
