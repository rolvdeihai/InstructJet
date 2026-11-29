// components/GuideQuiz.tsx
//
// "Understanding check" below a shared guide.
// Owner: reviews / edits the AI-drafted questions, then publishes them.
// Team member: explains each concept in their own words; the AI checks it.

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

interface OwnerQuestion {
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

const VERDICT_STYLES: Record<Result['verdict'], { label: string; icon: string; className: string }> = {
  understood: { label: 'Understood', icon: '✓', className: 'bg-green-100 text-green-800' },
  partial: { label: 'Partly there', icon: '!', className: 'bg-amber-100 text-amber-800' },
  misunderstood: { label: 'Revisit this', icon: '✕', className: 'bg-red-100 text-red-800' },
};

async function readJson(res: Response): Promise<any> {
  try { return await res.json(); } catch { return { error: `Request failed (${res.status})` }; }
}

export default function GuideQuiz({ guideId }: { guideId: string }) {
  const [loading, setLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [status, setStatus] = useState<'draft' | 'published' | null>(null);
  const [ownerQuestions, setOwnerQuestions] = useState<OwnerQuestion[]>([]);
  const [publicQs, setPublicQs] = useState<PublicQuestion[]>([]);
  const [responses, setResponses] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);

  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/guides/${guideId}/quiz`, { credentials: 'include' });
    const data = await readJson(res);
    setLoading(false);
    if (!res.ok) { setError(data.error || 'Could not load the understanding check'); return; }
    setIsOwner(!!data.isOwner);
    setStatus(data.quiz?.status || null);
    if (!data.isOwner) { setPublicQs(data.quiz?.questions || []); return; }
    setOwnerQuestions(data.quiz?.questions || []);
    setResponses(data.responses || 0);
    if (data.quiz) return;

    // First visit after publishing the guide: draft the questions for review.
    setGenerating(true);
    const gen = await fetch(`/api/guides/${guideId}/quiz`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'generate' }),
    });
    const genData = await readJson(gen);
    setGenerating(false);
    if (!gen.ok) { setError(genData.error || 'Could not generate questions'); return; }
    setOwnerQuestions(genData.quiz.questions);
    setStatus(genData.quiz.status);
  }, [guideId]);

  useEffect(() => { load(); }, [load]);

  if (loading) return null;
  if (generating) {
    return (
      <Section>
        <h2 className="text-xl font-semibold text-gray-900">🧠 Understanding check</h2>
        <p className="text-sm text-gray-500 mt-1 animate-pulse">
          Drafting a few questions to check your team understood this guide. You'll review them before anyone sees them…
        </p>
      </Section>
    );
  }

  if (isOwner) {
    if (preview) {
      return (
        <Section>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium px-2 py-0.5 rounded bg-blue-100 text-blue-800">Preview — your answers are not saved</span>
            <button onClick={() => setPreview(false)} className="text-sm text-primary-600 hover:underline">← Back to editing</button>
          </div>
          <MemberQuiz guideId={guideId} questions={ownerQuestions.map(({ id, concept, question }) => ({ id, concept, question }))} canSubmit={status === 'published'} />
        </Section>
      );
    }
    return (
      <OwnerEditor
        guideId={guideId}
        status={status}
        questions={ownerQuestions}
        responses={responses}
        error={error}
        onChange={(q, s) => { setOwnerQuestions(q); if (s) setStatus(s); }}
        onError={setError}
        onPreview={() => setPreview(true)}
      />
    );
  }

  if (!publicQs.length) return null;
  return (
    <Section>
      <MemberQuiz guideId={guideId} questions={publicQs} canSubmit />
    </Section>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return <section className="mt-10 pt-8 border-t border-gray-200 not-prose">{children}</section>;
}

// ─── Owner: review before publishing ─────────────────────────────────────────
function OwnerEditor({
  guideId, status, questions, responses, error, onChange, onError, onPreview,
}: {
  guideId: string;
  status: 'draft' | 'published' | null;
  questions: OwnerQuestion[];
  responses: number;
  error: string | null;
  onChange: (q: OwnerQuestion[], status?: 'draft' | 'published') => void;
  onError: (e: string | null) => void;
  onPreview: () => void;
}) {
  const [draft, setDraft] = useState<OwnerQuestion[]>(questions);
  const [busy, setBusy] = useState<null | 'save' | 'publish' | 'unpublish' | 'regenerate'>(null);
  const [open, setOpen] = useState(status !== 'published');
  const dirty = JSON.stringify(draft) !== JSON.stringify(questions);

  useEffect(() => { setDraft(questions); }, [questions]);

  const update = (idx: number, patch: Partial<OwnerQuestion>) =>
    setDraft(d => d.map((q, i) => (i === idx ? { ...q, ...patch } : q)));

  const save = async (nextStatus?: 'draft' | 'published') => {
    setBusy(nextStatus === 'published' ? 'publish' : nextStatus === 'draft' ? 'unpublish' : 'save');
    onError(null);
    const res = await fetch(`/api/guides/${guideId}/quiz`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: draft, ...(nextStatus ? { status: nextStatus } : {}) }),
    });
    const data = await readJson(res);
    setBusy(null);
    if (!res.ok) { onError(data.error || 'Could not save'); return; }
    onChange(data.quiz.questions, data.quiz.status);
    if (nextStatus === 'published') setOpen(false);
  };

  const regenerate = async () => {
    if (status === 'published' && !window.confirm('Replace the published questions with a new AI draft? Your team will not see the quiz until you publish again.')) return;
    setBusy('regenerate');
    onError(null);
    const res = await fetch(`/api/guides/${guideId}/quiz`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'regenerate' }),
    });
    const data = await readJson(res);
    setBusy(null);
    if (!res.ok) { onError(data.error || 'Could not generate questions'); return; }
    onChange(data.quiz.questions, data.quiz.status);
  };

  const addQuestion = () =>
    setDraft(d => [...d, { id: Math.random().toString(36).slice(2, 10), concept: '', section: null, question: '', expected_points: [] }]);

  return (
    <Section>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold text-gray-900">🧠 Understanding check</h2>
            {status === 'published' ? (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-green-100 text-green-800">✓ Live for your team</span>
            ) : (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-amber-100 text-amber-800">Draft — only you can see this</span>
            )}
          </div>
          <p className="text-sm text-gray-600 mt-1 max-w-2xl">
            Your team explains each idea in their own words (the Feynman method) and the AI checks their understanding.
            {status !== 'published' && ' Review the questions, then publish them.'}
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          {responses > 0 && (
            <Link href={`/insights/${guideId}#quiz`} className="text-primary-600 hover:underline font-medium">
              View {responses} response{responses > 1 ? 's' : ''} →
            </Link>
          )}
          {status === 'published' && (
            <button onClick={() => setOpen(o => !o)} className="text-gray-600 hover:text-gray-900">
              {open ? 'Hide questions' : 'Edit questions'}
            </button>
          )}
        </div>
      </div>

      {error && <div className="mb-4 p-3 rounded-lg bg-red-50 text-sm text-red-800">{error}</div>}

      {open && (
        <>
          {!draft.length && !error && <p className="text-sm text-gray-500 mb-4">No questions yet.</p>}
          <ol className="space-y-4">
            {draft.map((q, idx) => (
              <li key={q.id} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <input
                    value={q.concept}
                    onChange={e => update(idx, { concept: e.target.value })}
                    placeholder="Concept (e.g. Refund approval)"
                    className="flex-1 text-xs font-semibold uppercase tracking-wide text-gray-600 bg-transparent border-0 border-b border-dashed border-gray-300 focus:ring-0 focus:border-primary-500 px-0"
                  />
                  <button onClick={() => setDraft(d => d.filter((_, i) => i !== idx))} className="text-xs text-red-600 hover:underline">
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
                  onBlur={() => update(idx, { expected_points: q.expected_points.map(p => p.trim()).filter(Boolean) })}
                  rows={Math.max(2, q.expected_points.length)}
                  className="w-full text-sm border border-gray-300 rounded-lg p-2 bg-white focus:ring-primary-500 focus:border-primary-500"
                />
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center gap-2 mt-4">
            {draft.length < 6 && (
              <button onClick={addQuestion} className="px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">+ Add question</button>
            )}
            <button onClick={regenerate} disabled={!!busy} className="px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50">
              {busy === 'regenerate' ? 'Generating…' : '↻ Regenerate'}
            </button>
            {draft.length > 0 && (
              <button onClick={onPreview} disabled={dirty} title={dirty ? 'Save your changes first' : undefined} className="px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50">
                Try it yourself
              </button>
            )}
            <div className="flex-1" />
            {status === 'published' ? (
              <>
                <button onClick={() => save('draft')} disabled={!!busy} className="px-3 py-2 text-sm text-gray-700 hover:text-gray-900 disabled:opacity-50">
                  {busy === 'unpublish' ? 'Unpublishing…' : 'Unpublish'}
                </button>
                <button onClick={() => save()} disabled={!!busy || !dirty} className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
                  {busy === 'save' ? 'Saving…' : 'Save changes'}
                </button>
              </>
            ) : (
              <>
                <button onClick={() => save()} disabled={!!busy || !dirty} className="px-3 py-2 text-sm text-gray-700 hover:text-gray-900 disabled:opacity-50">
                  {busy === 'save' ? 'Saving…' : 'Save draft'}
                </button>
                <button onClick={() => save('published')} disabled={!!busy || !draft.some(q => q.question.trim())} className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
                  {busy === 'publish' ? 'Publishing…' : 'Publish to team'}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </Section>
  );
}

// ─── Team member: answer + feedback ──────────────────────────────────────────
function MemberQuiz({ guideId, questions, canSubmit }: { guideId: string; questions: PublicQuestion[]; canSubmit: boolean }) {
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
        <button
          onClick={() => setResults(null)}
          className="mt-4 text-sm text-primary-600 hover:underline"
        >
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
      {canSubmit ? (
        <button
          type="submit"
          disabled={submitting || !name.trim() || !Object.values(answers).some(a => a.trim())}
          className="mt-4 px-5 py-2.5 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
        >
          {submitting ? 'Checking your answers…' : 'Check my understanding'}
        </button>
      ) : (
        <p className="mt-4 text-sm text-gray-500">Publish the quiz to try the AI check. Answers you submit as the owner are never saved.</p>
      )}
    </form>
  );
}
