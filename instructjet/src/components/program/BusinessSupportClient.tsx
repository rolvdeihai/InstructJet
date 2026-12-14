// src/components/program/BusinessSupportClient.tsx
//
// /business-support: the member area of the Business Support Program. Each
// section (?tab=) is also listed in the app sidebar (support-sections.ts).
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { resolveSection, sectionHref, SUPPORT_SECTIONS, type SupportSection } from '@/lib/program/support-sections';
import {
  BUSINESS_CATEGORIES,
  BUSINESS_STAGES,
  CAPSTONE_EDITABLE,
  CAPSTONE_QUESTIONS,
  CAPSTONE_STATUS_LABEL,
  CATALOG_TYPES,
  EVENT_FORMATS,
  FUNDING_OPTIONS,
  MIN_CERTIFICATES,
  REQUIRED_PROFILE_FIELDS,
  REVENUE_RANGES,
  TEAM_SIZES,
  type CapstoneCertificate,
  type CapstoneProject,
  type ProgramProfile,
} from '@/lib/program/config';
import {
  COMMITMENTS,
  CONTACT_METHODS,
  CURRENCIES,
  FUNDING_TYPES,
  HELPER_KINDS,
  OTHER_KINDS,
  OTHER_TOPICS,
  REQUEST_STATUS_LABEL,
  requestTitle,
  UNPAID,
  URGENCIES,
  WAGE_PERIODS,
  WORK_MODES,
  type FundingDetails,
  type HelperDetails,
  type OtherDetails,
  type RequestStatus,
  type RequestType,
} from '@/lib/program/requests';

interface Capstone {
  id: string;
  status: string;
  certificates: CapstoneCertificate[];
  answers: Record<string, string>;
  project: CapstoneProject;
  submitted_at: string | null;
  claimed_at: string | null;
  review_notes: string | null;
}

interface ProgramState {
  participant: { id: string; status: string; subscribed_at: string; email_opt_out: boolean } | null;
  profile: ProgramProfile;
  profileComplete: boolean;
  capstone: Capstone | null;
  capstoneUnlocked: boolean;
  capstoneUnlockAt: string;
  discordUrl: string | null;
  lastEmail: { subject: string; sent_at: string } | null;
  emailSchedule?: { lessonEveryDays: number; digestEveryDays: number; paused: boolean };
}

const input =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20';
const label = 'block text-sm font-medium text-gray-700 mb-1';
const card = 'rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 shadow-sm';

function Field({ title, hint, children, required }: { title: string; hint?: string; children: React.ReactNode; required?: boolean }) {
  return (
    <div>
      <label className={label}>
        {title}
        {required && <span className="text-primary-600"> *</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

function Banner({ tone, children }: { tone: 'info' | 'success' | 'warn' | 'error'; children: React.ReactNode }) {
  const tones = {
    info: 'bg-blue-50 text-blue-800 border-blue-200',
    success: 'bg-green-50 text-green-800 border-green-200',
    warn: 'bg-amber-50 text-amber-800 border-amber-200',
    error: 'bg-red-50 text-red-800 border-red-200',
  };
  return <div className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>{children}</div>;
}

/* ─── Business profile ─────────────────────────────────────────── */
function ProfileForm({
  initial,
  onSaved,
  onNext,
}: {
  initial: ProgramProfile;
  onSaved: (complete: boolean, profile: ProgramProfile) => void;
  onNext: () => void;
}) {
  const [p, setP] = useState<ProgramProfile>({ opportunities: CATALOG_TYPES.filter((t) => t.value !== 'other').map((t) => t.value), event_format: 'both', language: 'en', ...initial });
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; msg: string; complete?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const filled = REQUIRED_PROFILE_FIELDS.filter((k) => {
    const v = p[k];
    return typeof v === 'string' ? v.trim().length > 0 : !!v;
  }).length;

  const set = (k: keyof ProgramProfile) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setP({ ...p, [k]: e.target.value });
  const toggleOpp = (v: string) => {
    const cur = p.opportunities || [];
    setP({ ...p, opportunities: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch('/api/program/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: p }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save');
      setStatus({
        tone: 'success',
        complete: !!data.profileComplete,
        msg: data.profileComplete
          ? 'Saved. Your weekly picks will be matched to this profile.'
          : 'Saved. Fill in the fields marked * so we can match opportunities to you.',
      });
      onSaved(!!data.profileComplete, p);
    } catch (err) {
      setStatus({ tone: 'error', msg: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-6">
      <div className="sticky top-[7.25rem] z-10 rounded-xl border border-gray-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur md:top-20">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-gray-700">
            {filled === REQUIRED_PROFILE_FIELDS.length ? 'All required fields done' : `${filled} of ${REQUIRED_PROFILE_FIELDS.length} required fields`}
          </span>
          <button type="submit" disabled={saving} className="font-semibold text-primary-700 hover:underline disabled:opacity-60">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
          <div className="h-full rounded-full bg-primary-600 transition-all" style={{ width: `${(filled / REQUIRED_PROFILE_FIELDS.length) * 100}%` }} />
        </div>
      </div>
      <section className={card}>
        <h3 className="text-lg font-semibold text-gray-900">Your business</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field title="Business name" required>
            <input className={input} value={p.business_name || ''} onChange={set('business_name')} maxLength={120} />
          </Field>
          <Field title="Business category" required>
            <select className={input} value={p.business_category || ''} onChange={set('business_category')}>
              <option value="">Select…</option>
              {BUSINESS_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field title="Niche / sub-industry" hint="e.g. specialty coffee, B2B SaaS for clinics, batik fashion">
            <input className={input} value={p.sub_industry || ''} onChange={set('sub_industry')} maxLength={120} />
          </Field>
          <Field title="Website or social media">
            <input className={input} value={p.website || ''} onChange={set('website')} placeholder="https://" maxLength={300} />
          </Field>
          <div className="sm:col-span-2">
            <Field title="What does your business do?" required hint="Products/services, how you sell, what makes you different.">
              <textarea className={input} rows={4} value={p.description || ''} onChange={set('description')} maxLength={2000} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field title="Who are your customers?">
              <textarea className={input} rows={2} value={p.target_customers || ''} onChange={set('target_customers')} maxLength={1000} />
            </Field>
          </div>
        </div>
      </section>

      <section className={card}>
        <h3 className="text-lg font-semibold text-gray-900">Size & stage</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field title="Stage" required>
            <select className={input} value={p.stage || ''} onChange={set('stage')}>
              <option value="">Select…</option>
              {BUSINESS_STAGES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field title="Years operating">
            <input className={input} value={p.years_operating || ''} onChange={set('years_operating')} maxLength={20} />
          </Field>
          <Field title="Team size" required>
            <select className={input} value={p.team_size || ''} onChange={set('team_size')}>
              <option value="">Select…</option>
              {TEAM_SIZES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field title="Monthly revenue">
            <select className={input} value={p.monthly_revenue || ''} onChange={set('monthly_revenue')}>
              <option value="">Select…</option>
              {REVENUE_RANGES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
        </div>
      </section>

      <section className={card}>
        <h3 className="text-lg font-semibold text-gray-900">Growth</h3>
        <div className="mt-4 grid gap-4">
          <Field title="Growth goals for the next 6–12 months" required>
            <textarea className={input} rows={3} value={p.growth_goals || ''} onChange={set('growth_goals')} maxLength={2000} />
          </Field>
          <Field title="The one number you want to grow" hint="e.g. monthly revenue from Rp20jt to Rp50jt, 100 repeat customers, 3 new hires">
            <input className={input} value={p.growth_metric || ''} onChange={set('growth_metric')} maxLength={300} />
          </Field>
          <Field title="Biggest challenges right now" required hint="Team, hiring, cash flow, marketing, operations, delegation…">
            <textarea className={input} rows={3} value={p.challenges || ''} onChange={set('challenges')} maxLength={2000} />
          </Field>
          <Field title="Leadership or business skills you want to learn">
            <textarea className={input} rows={2} value={p.skills_to_learn || ''} onChange={set('skills_to_learn')} maxLength={1000} />
          </Field>
        </div>
      </section>

      <section className={card}>
        <h3 className="text-lg font-semibold text-gray-900">What should we send you?</h3>
        <p className="mt-1 text-sm text-gray-500">Every week we pick the most relevant opportunities for you from our catalog.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {CATALOG_TYPES.filter((t) => t.value !== 'other').map((t) => {
            const on = p.opportunities?.includes(t.value);
            return (
              <button
                type="button"
                key={t.value}
                onClick={() => toggleOpp(t.value)}
                className={`rounded-full border px-4 py-2 text-sm transition ${on ? 'border-primary-600 bg-primary-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field title="Funding">
            <select className={input} value={p.funding || ''} onChange={set('funding')}>
              <option value="">Select…</option>
              {FUNDING_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
          <Field title="Event format">
            <select className={input} value={p.event_format || 'both'} onChange={set('event_format')}>
              {EVENT_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
          <Field title="City">
            <input className={input} value={p.city || ''} onChange={set('city')} maxLength={80} />
          </Field>
          <Field title="Country" required>
            <input className={input} value={p.country || ''} onChange={set('country')} maxLength={80} />
          </Field>
          <Field title="WhatsApp (optional)">
            <input className={input} value={p.whatsapp || ''} onChange={set('whatsapp')} maxLength={40} />
          </Field>
          <Field title="Email language">
            <select className={input} value={p.language || 'en'} onChange={set('language')}>
              <option value="en">English</option>
              <option value="id">Bahasa Indonesia</option>
            </select>
          </Field>
        </div>
      </section>

      {status && (
        <Banner tone={status.tone}>
          {status.msg}
          {status.complete && (
            <>
              {' '}
              <button type="button" onClick={onNext} className="font-semibold underline">
                Next: ask us for what you need →
              </button>
            </>
          )}
        </Banner>
      )}
      <button
        type="submit"
        disabled={saving}
        className="w-full rounded-full bg-primary-600 px-6 py-3 font-semibold text-white transition hover:bg-primary-700 disabled:opacity-60 sm:w-auto"
      >
        {saving ? 'Saving…' : 'Save business profile'}
      </button>
    </form>
  );
}

/* ─── Capstone ────────────────────────────────────────────────── */
function CapstoneSection({ state, onChanged }: { state: ProgramState; onChanged: () => void }) {
  const c = state.capstone;
  const [certs, setCerts] = useState<CapstoneCertificate[]>(
    c?.certificates?.length ? c.certificates : [{ name: '', issuer: '', url: '' }]
  );
  const [answers, setAnswers] = useState<Record<string, string>>(c?.answers || {});
  const [project, setProject] = useState<CapstoneProject>(c?.project || {});
  const [busy, setBusy] = useState<'save' | 'submit' | 'claim' | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  if (!state.capstoneUnlocked) {
    const unlock = new Date(state.capstoneUnlockAt);
    const days = Math.max(0, Math.ceil((unlock.getTime() - Date.now()) / 86_400_000));
    return (
      <div className={card}>
        <h3 className="text-lg font-semibold text-gray-900">Capstone project · locked</h3>
        <p className="mt-2 text-gray-600">
          Your capstone opens after 3 months in the program, on{' '}
          <strong>{unlock.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}</strong> ({days} day
          {days === 1 ? '' : 's'} to go).
        </p>
        <p className="mt-3 text-sm text-gray-600">To prepare, keep:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-600">
          <li>the shareable links of every certificate you earn from the courses we send you,</li>
          <li>notes on leadership changes you make and the results (numbers help),</li>
          <li>one real business problem you want to solve as your capstone project.</li>
        </ul>
        <p className="mt-3 text-sm text-gray-600">Completing the capstone lets you claim <strong>Claude Cowork</strong>.</p>
      </div>
    );
  }

  const status = c?.status || 'draft';
  const editable = CAPSTONE_EDITABLE.includes(status);

  const send = async (action: 'save' | 'submit' | 'claim') => {
    setBusy(action);
    setMsg(null);
    try {
      const res = await fetch('/api/program/capstone', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, certificates: certs, answers, project }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong');
      setMsg({
        tone: 'success',
        text:
          action === 'claim'
            ? 'Claim sent. We will review your capstone and send your Claude Cowork access by email.'
            : action === 'submit'
              ? 'Capstone submitted. You can now claim Claude Cowork.'
              : 'Draft saved.',
      });
      onChanged();
    } catch (e) {
      setMsg({ tone: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const setCert = (i: number, k: keyof CapstoneCertificate, v: string) => setCerts(certs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  return (
    <div className="space-y-6">
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-gray-900">Capstone project</h3>
          <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">{CAPSTONE_STATUS_LABEL[status]}</span>
        </div>
        <p className="mt-2 text-sm text-gray-600">
          Show what you learned: share your certificates, answer the questions, and describe one real project you completed. Submit it, then claim Claude Cowork.
        </p>
        {status === 'rejected' && c?.review_notes && (
          <div className="mt-4">
            <Banner tone="warn">
              <strong>Feedback from the reviewer:</strong> {c.review_notes}
            </Banner>
          </div>
        )}
        {status === 'claimed' && <div className="mt-4"><Banner tone="info">Your claim is being reviewed. We will email you.</Banner></div>}
        {status === 'approved' && <div className="mt-4"><Banner tone="success">Approved! Your Claude Cowork access is on its way.</Banner></div>}
        {status === 'fulfilled' && <div className="mt-4"><Banner tone="success">Claude Cowork has been granted. Congratulations on finishing the program!</Banner></div>}
      </div>

      <fieldset disabled={!editable} className="space-y-6 disabled:opacity-80">
        <section className={card}>
          <h4 className="font-semibold text-gray-900">1. Your certificates</h4>
          <p className="mt-1 text-sm text-gray-500">
            The shareable links (Coursera, Google, Scrum.org, HubSpot, LinkedIn…) of certificates you earned during the program. At least {MIN_CERTIFICATES}.
          </p>
          <div className="mt-4 space-y-3">
            {certs.map((cert, i) => (
              <div key={i} className="grid gap-2 rounded-xl border border-gray-100 bg-gray-50 p-3 sm:grid-cols-[1fr_0.7fr_1.3fr_auto]">
                <input className={input} placeholder="Certificate name" value={cert.name} onChange={(e) => setCert(i, 'name', e.target.value)} />
                <input className={input} placeholder="Issuer" value={cert.issuer} onChange={(e) => setCert(i, 'issuer', e.target.value)} />
                <input className={input} placeholder="https://… shareable link" value={cert.url} onChange={(e) => setCert(i, 'url', e.target.value)} />
                <button
                  type="button"
                  onClick={() => setCerts(certs.length > 1 ? certs.filter((_, j) => j !== i) : [{ name: '', issuer: '', url: '' }])}
                  className="rounded-lg px-3 py-2 text-sm text-gray-500 hover:bg-gray-200"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setCerts([...certs, { name: '', issuer: '', url: '' }])} className="mt-3 text-sm font-medium text-primary-600 hover:underline">
            + Add certificate
          </button>
        </section>

        <section className={card}>
          <h4 className="font-semibold text-gray-900">2. Check your understanding</h4>
          <div className="mt-4 space-y-5">
            {CAPSTONE_QUESTIONS.map((q, i) => {
              const len = (answers[q.id] || '').trim().length;
              return (
                <div key={q.id}>
                  <label className={label}>
                    {i + 1}. {q.question}
                  </label>
                  <textarea className={input} rows={4} value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} maxLength={5000} />
                  <p className={`mt-1 text-xs ${len >= q.minChars ? 'text-green-600' : 'text-gray-400'}`}>
                    {len} / {q.minChars} characters minimum
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section className={card}>
          <h4 className="font-semibold text-gray-900">3. Capstone project</h4>
          <p className="mt-1 text-sm text-gray-500">One real improvement you led in your business during the program.</p>
          <div className="mt-4 grid gap-4">
            <Field title="Project title" required>
              <input className={input} value={project.title || ''} onChange={(e) => setProject({ ...project, title: e.target.value })} maxLength={200} />
            </Field>
            <Field title="The problem" required>
              <textarea className={input} rows={3} value={project.problem || ''} onChange={(e) => setProject({ ...project, problem: e.target.value })} maxLength={3000} />
            </Field>
            <Field title="What you did (and how you led your team through it)" required>
              <textarea className={input} rows={4} value={project.solution || ''} onChange={(e) => setProject({ ...project, solution: e.target.value })} maxLength={3000} />
            </Field>
            <Field title="Outcome" required hint="Results, numbers, what you would do differently.">
              <textarea className={input} rows={3} value={project.outcome || ''} onChange={(e) => setProject({ ...project, outcome: e.target.value })} maxLength={3000} />
            </Field>
            <Field title="Link to evidence (optional)" hint="Slides, document, photos, SOP, website…">
              <input className={input} value={project.link || ''} onChange={(e) => setProject({ ...project, link: e.target.value })} placeholder="https://" maxLength={500} />
            </Field>
          </div>
        </section>
      </fieldset>

      {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}

      <div className="flex flex-col gap-3 sm:flex-row">
        {editable && (
          <>
            <button
              onClick={() => send('save')}
              disabled={!!busy}
              className="rounded-full border border-gray-300 bg-white px-6 py-3 font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60"
            >
              {busy === 'save' ? 'Saving…' : 'Save draft'}
            </button>
            <button
              onClick={() => send('submit')}
              disabled={!!busy}
              className="rounded-full bg-gray-900 px-6 py-3 font-semibold text-white hover:bg-black disabled:opacity-60"
            >
              {busy === 'submit' ? 'Submitting…' : status === 'submitted' ? 'Update submission' : 'Submit capstone'}
            </button>
          </>
        )}
        {status === 'submitted' && (
          <button
            onClick={() => send('claim')}
            disabled={!!busy}
            className="rounded-full bg-primary-600 px-6 py-3 font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
          >
            {busy === 'claim' ? 'Sending claim…' : 'Claim Claude Cowork'}
          </button>
        )}
      </div>
    </div>
  );
}

/* ─── Help requests: helper / worker, funding / investment ───── */
interface HelpRequest {
  id: string;
  type: RequestType;
  status: RequestStatus;
  details: Record<string, string>;
  admin_message: string | null;
  reviewed_at: string | null;
  created_at: string;
}

const REQUEST_TONE: Record<RequestStatus, string> = {
  pending: 'bg-blue-100 text-blue-800',
  approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
  withdrawn: 'bg-gray-100 text-gray-600',
};

function HelperForm({ d, set }: { d: HelperDetails; set: (k: keyof HelperDetails, v: string) => void }) {
  const unpaid = d.wage_period === UNPAID;
  const on = (k: keyof HelperDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <span className={label}>I am looking for a</span>
        <div className="inline-flex rounded-full border border-gray-300 bg-gray-50 p-1">
          {HELPER_KINDS.map((k) => (
            <button
              type="button"
              key={k.value}
              onClick={() => set('kind', k.value)}
              className={`rounded-full px-5 py-1.5 text-sm font-semibold transition ${d.kind === k.value ? 'bg-primary-600 text-white shadow' : 'text-gray-700 hover:text-gray-900'}`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-gray-500">{HELPER_KINDS.find((k) => k.value === d.kind)?.hint}</p>
      </div>
      <div className="sm:col-span-2">
        <Field title="Role title" required hint="e.g. Social media admin, Barista, Bookkeeper, Delivery driver">
          <input className={input} value={d.role_title || ''} onChange={on('role_title')} maxLength={150} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field title="What do you need help with?" required hint="The tasks, the problem to solve, and what a good result looks like.">
          <textarea className={input} rows={4} value={d.help_needed || ''} onChange={on('help_needed')} maxLength={3000} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field title="Skills or experience needed">
          <textarea className={input} rows={2} value={d.skills || ''} onChange={on('skills')} maxLength={1000} />
        </Field>
      </div>
      <Field title="Commitment">
        <select className={input} value={d.commitment || ''} onChange={on('commitment')}>
          <option value="">Select…</option>
          {COMMITMENTS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <Field title="Work mode">
        <select className={input} value={d.work_mode || ''} onChange={on('work_mode')}>
          <option value="">Select…</option>
          {WORK_MODES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <Field title="Location" hint="City or area, if on-site or hybrid">
        <input className={input} value={d.location || ''} onChange={on('location')} maxLength={150} />
      </Field>
      <Field title="How many people?">
        <input className={input} inputMode="numeric" value={d.headcount || ''} onChange={on('headcount')} maxLength={6} placeholder="1" />
      </Field>
      <div className="sm:col-span-2">
        <span className={label}>
          Wage you can offer<span className="text-primary-600"> *</span>
        </span>
        <div className={`grid gap-2 ${unpaid ? 'sm:grid-cols-[1fr_3fr]' : 'grid-cols-2 sm:grid-cols-[1fr_0.8fr_1fr_1fr]'}`}>
          <select className={input} value={d.wage_period || ''} onChange={on('wage_period')} aria-label="Wage period">
            <option value="">Paid…</option>
            {WAGE_PERIODS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          {unpaid ? (
            <p className="self-center text-sm text-gray-500">No wage: this is a volunteer / unpaid role.</p>
          ) : (
            <>
              <select className={input} value={d.wage_currency || 'IDR'} onChange={on('wage_currency')} aria-label="Currency">
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <input className={input} inputMode="decimal" placeholder="From" value={d.wage_min || ''} onChange={on('wage_min')} aria-label="Wage from" />
              <input className={input} inputMode="decimal" placeholder="To (optional)" value={d.wage_max || ''} onChange={on('wage_max')} aria-label="Wage to" />
            </>
          )}
        </div>
      </div>
      <Field title="Start date">
        <input type="date" className={input} value={d.start_date || ''} onChange={on('start_date')} />
      </Field>
      <div className="sm:col-span-2">
        <Field title="Anything else?">
          <textarea className={input} rows={2} value={d.notes || ''} onChange={on('notes')} maxLength={2000} />
        </Field>
      </div>
    </div>
  );
}

function FundingForm({ d, set }: { d: FundingDetails; set: (k: keyof FundingDetails, v: string) => void }) {
  const on = (k: keyof FundingDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field title="Type of funding" required>
        <select className={input} value={d.funding_type || ''} onChange={on('funding_type')}>
          <option value="">Select…</option>
          {FUNDING_TYPES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <div>
        <span className={label}>
          Amount you want to raise<span className="text-primary-600"> *</span>
        </span>
        <div className="grid grid-cols-[0.8fr_2fr] gap-2">
          <select className={input} value={d.currency || 'IDR'} onChange={on('currency')} aria-label="Currency">
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input className={input} inputMode="decimal" value={d.amount || ''} onChange={on('amount')} aria-label="Amount" />
        </div>
      </div>
      <div className="sm:col-span-2">
        <Field title="How will you use the funds?" required hint="e.g. 40% inventory, 30% marketing, 30% second outlet">
          <textarea className={input} rows={3} value={d.use_of_funds || ''} onChange={on('use_of_funds')} maxLength={3000} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field title="Traction so far" hint="Revenue, growth, customers, partnerships — numbers help.">
          <textarea className={input} rows={3} value={d.traction || ''} onChange={on('traction')} maxLength={2000} />
        </Field>
      </div>
      <Field title="Equity you would offer" hint="For equity investment, e.g. 10%">
        <input className={input} value={d.equity_offered || ''} onChange={on('equity_offered')} maxLength={200} />
      </Field>
      <Field title="When do you need it?" hint="e.g. within 3 months">
        <input className={input} value={d.timeline || ''} onChange={on('timeline')} maxLength={200} />
      </Field>
      <Field title="Raised funding before?" hint="From whom and how much, if any">
        <input className={input} value={d.raised_before || ''} onChange={on('raised_before')} maxLength={500} />
      </Field>
      <Field title="Pitch deck or business plan link">
        <input className={input} value={d.pitch_deck_url || ''} onChange={on('pitch_deck_url')} placeholder="https://" maxLength={500} />
      </Field>
      <div className="sm:col-span-2">
        <Field title="Anything else?">
          <textarea className={input} rows={2} value={d.notes || ''} onChange={on('notes')} maxLength={2000} />
        </Field>
      </div>
    </div>
  );
}

/* ─── Shared pieces for the request sections ─────────────────── */
const EMAIL_CHECK_NOTE =
  'We just emailed you a confirmation. Not in your inbox within a few minutes? Check Spam and Promotions, and mark it as “Not spam” so our reply reaches you.';

function Aside({ title, children, tone = 'white' }: { title: string; children: React.ReactNode; tone?: 'white' | 'amber' | 'indigo' }) {
  const tones = {
    white: 'border-gray-200 bg-white',
    amber: 'border-amber-200 bg-amber-50',
    indigo: 'border-indigo-100 bg-indigo-50',
  };
  return (
    <section className={`rounded-2xl border p-5 shadow-sm ${tones[tone]}`}>
      <h4 className="font-semibold text-gray-900">{title}</h4>
      <div className="mt-3 text-sm text-gray-700">{children}</div>
    </section>
  );
}

function Steps({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-600 text-xs font-bold text-white">{i + 1}</span>
          <div>
            <p className="font-medium text-gray-900">{s.title}</p>
            <p className="text-gray-600">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="divide-y divide-gray-100">
      {items.map((f) => (
        <details key={f.q} className="group py-2">
          <summary className="cursor-pointer list-none font-medium text-gray-900 marker:hidden">
            <span className="mr-1 inline-block text-primary-600 transition group-open:rotate-90">›</span> {f.q}
          </summary>
          <p className="mt-1 pl-4 text-gray-600">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

/** Sends one request of `type` and shows the result; the fields are the children. */
function RequestComposer({
  type,
  details,
  inactive,
  submitLabel,
  onSent,
  children,
}: {
  type: RequestType;
  details: object;
  inactive: boolean;
  submitLabel: string;
  onSent: () => void;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/program/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, details }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send. Please try again.');
      setMsg({ tone: 'success', text: `Sent! Our team is on it. ${EMAIL_CHECK_NOTE}` });
      onSent();
    } catch (err) {
      setMsg({ tone: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      {inactive && (
        <div className="mb-4">
          <Banner tone="warn">Your membership is not active, so new requests are paused. Contact us if this is a mistake.</Banner>
        </div>
      )}
      <fieldset disabled={inactive || busy} className="disabled:opacity-70">
        {children}
      </fieldset>
      {msg && (
        <div className="mt-4">
          <Banner tone={msg.tone}>{msg.text}</Banner>
        </div>
      )}
      <button
        type="submit"
        disabled={inactive || busy}
        className="mt-5 w-full rounded-full bg-primary-600 px-6 py-3 font-semibold text-white transition hover:bg-primary-700 disabled:opacity-60 sm:w-auto"
      >
        {busy ? 'Sending…' : submitLabel}
      </button>
    </form>
  );
}

function RequestList({ title, requests, onChanged, empty }: { title: string; requests: HelpRequest[] | null; onChanged: () => void; empty: string }) {
  const withdraw = async (id: string) => {
    if (!window.confirm('Withdraw this request? You can always send a new one.')) return;
    const res = await fetch('/api/program/requests', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'withdraw' }),
    });
    if (res.ok) onChanged();
  };

  return (
    <div className={card}>
      <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
      {requests === null && <p className="mt-3 text-sm text-gray-500">Loading…</p>}
      {requests?.length === 0 && <p className="mt-3 text-sm text-gray-500">{empty}</p>}
      <ul className="mt-3 space-y-3">
        {requests?.map((r) => (
          <li key={r.id} className="rounded-xl border border-gray-100 bg-gray-50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900">{requestTitle(r.type, r.details)}</p>
                <p className="text-xs text-gray-500">
                  Sent {new Date(r.created_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${REQUEST_TONE[r.status]}`}>{REQUEST_STATUS_LABEL[r.status]}</span>
            </div>
            {r.status === 'pending' && (
              <p className="mt-2 text-xs text-gray-500">We are working on it and will email you. Keep an eye on your inbox (and Spam).</p>
            )}
            {r.admin_message && (r.status === 'approved' || r.status === 'rejected') && (
              <p className="mt-3 whitespace-pre-wrap rounded-lg bg-white p-3 text-sm text-gray-700">{r.admin_message}</p>
            )}
            {r.status === 'pending' && (
              <button onClick={() => withdraw(r.id)} className="mt-2 text-xs font-medium text-gray-500 hover:text-red-600 hover:underline">
                Withdraw request
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SectionHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-600">{eyebrow}</p>
      <h2 className="mt-1 text-2xl font-bold text-gray-900">{title}</h2>
      <div className="mt-2 max-w-2xl text-gray-600">{children}</div>
    </div>
  );
}

/* ─── Find helpers ────────────────────────────────────────────── */
const HELPER_TEMPLATES: { label: string; d: HelperDetails }[] = [
  {
    label: 'Social media admin',
    d: {
      kind: 'helper',
      role_title: 'Social media admin',
      help_needed: 'Plan and post 3–4 times a week on Instagram and TikTok, reply to comments and DMs, and send me a short monthly report of what worked.',
      skills: 'Canva, short video editing, friendly writing',
      commitment: 'Part-time',
      work_mode: 'Remote',
    },
  },
  {
    label: 'Bookkeeper',
    d: {
      kind: 'helper',
      role_title: 'Bookkeeper',
      help_needed: 'Record daily sales and expenses, reconcile the bank account every month and prepare a simple profit & loss report.',
      skills: 'Excel or accounting software, basic accounting',
      commitment: 'Freelance / per project',
      work_mode: 'Remote',
    },
  },
  {
    label: 'Shop / café staff',
    d: {
      kind: 'worker',
      role_title: 'Shop assistant',
      help_needed: 'Serve customers, run the cashier, restock shelves and keep the shop clean during opening hours.',
      skills: 'Friendly, reliable, basic maths',
      commitment: 'Full-time',
      work_mode: 'On-site',
    },
  },
  {
    label: 'Website builder',
    d: {
      kind: 'helper',
      role_title: 'Website builder',
      help_needed: 'Build a simple website with our products, prices, location, a WhatsApp button and Google Maps, that I can update myself afterwards.',
      skills: 'WordPress, Wix or similar',
      commitment: 'One-off task',
      work_mode: 'Remote',
    },
  },
  {
    label: 'Volunteer / intern',
    d: {
      kind: 'helper',
      role_title: 'Marketing intern',
      help_needed: 'Help with content ideas, customer research and simple design tasks while learning how a small business runs day to day.',
      skills: 'Curious, organised, keen to learn',
      commitment: 'Internship',
      work_mode: 'Hybrid',
      wage_period: UNPAID,
    },
  },
];

function HelpersSection({ inactive, requests, onChanged }: { inactive: boolean; requests: HelpRequest[] | null; onChanged: () => void }) {
  const [d, setD] = useState<HelperDetails>({ kind: 'helper', wage_currency: 'IDR' });
  const mine = requests?.filter((r) => r.type === 'helper') ?? null;

  return (
    <div className="space-y-6">
      <SectionHeader eyebrow="Find helpers" title="Get the people your business needs">
        Volunteers, interns, freelancers, part-time or full-time staff. Tell us who you need and we find them for you, from the InstructJet community and our
        network. You just choose who to talk to.
      </SectionHeader>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <div className={card}>
            <p className="text-sm font-medium text-gray-700">Not sure what to write? Start from an example and edit it:</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {HELPER_TEMPLATES.map((t) => (
                <button
                  type="button"
                  key={t.label}
                  onClick={() => setD({ wage_currency: d.wage_currency || 'IDR', ...t.d })}
                  className="rounded-full border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 transition hover:border-primary-400 hover:text-primary-700"
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="mt-6">
              <RequestComposer
                type="helper"
                details={d}
                inactive={inactive}
                submitLabel="Find me this person"
                onSent={() => {
                  setD({ kind: d.kind, wage_currency: d.wage_currency });
                  onChanged();
                }}
              >
                <HelperForm d={d} set={(k, v) => setD({ ...d, [k]: v })} />
              </RequestComposer>
            </div>
          </div>
          <RequestList title="Your helper requests" requests={mine} onChanged={onChanged} empty="No helper requests yet. Your first one takes about 3 minutes." />
        </div>

        <div className="space-y-4">
          <Aside title="How it works">
            <Steps
              steps={[
                { title: 'You tell us the role', body: 'What needs doing, how often, and what you can pay (unpaid volunteer roles are fine too).' },
                { title: 'We review it', body: 'Usually within a few days. If something is unclear we ask you, not reject you.' },
                { title: 'We search for you', body: 'The InstructJet community, volunteers, students and our partner network.' },
                { title: 'You get introductions', body: 'We email you the people who fit. You talk to them and decide.' },
              ]}
            />
          </Aside>
          <Aside title="Tips for a faster match" tone="amber">
            <ul className="list-disc space-y-1 pl-4">
              <li>Describe the tasks, not just the job title.</li>
              <li>Give an honest wage range, or say it is a volunteer role.</li>
              <li>Add a start date and where the work happens.</li>
              <li>Need several roles? Send one request per role.</li>
            </ul>
          </Aside>
          <Aside title="Questions">
            <Faq
              items={[
                { q: 'Does this cost extra?', a: 'No. Finding people is part of your program. You pay the person you hire directly, at the wage you agree with them.' },
                { q: 'Can I ask for volunteers or interns?', a: 'Yes. Choose “Volunteer / unpaid” as the wage. Many students and career-changers want real experience.' },
                { q: 'What if nobody fits?', a: 'We tell you why and what to change, and keep looking if you want us to.' },
                { q: 'Can I change my request?', a: 'Withdraw it and send a new one, or reply to our email with the changes.' },
              ]}
            />
          </Aside>
        </div>
      </div>
    </div>
  );
}

/* ─── Get investment ──────────────────────────────────────────── */
const FUNDING_GUIDE: { type: string; body: string }[] = [
  { type: 'Grant', body: 'Free money for a specific purpose. Competitive, often with deadlines. You keep full ownership.' },
  { type: 'Loan / debt', body: 'Borrow and repay with interest. You keep ownership. Best when you already have steady revenue.' },
  { type: 'Equity investment', body: 'Sell a share of your company to an investor. For businesses that can grow fast.' },
  { type: 'Revenue-based financing', body: 'Repay as a % of your monthly revenue. Payments shrink when sales are slow.' },
  { type: 'Not sure yet', body: 'Totally fine. Pick “need advice”, give a rough amount, and we will help you choose.' },
];

function InvestmentSection({ inactive, requests, onChanged, go }: { inactive: boolean; requests: HelpRequest[] | null; onChanged: () => void; go: (s: SupportSection) => void }) {
  const [d, setD] = useState<FundingDetails>({ currency: 'IDR' });
  const mine = requests?.filter((r) => r.type === 'funding') ?? null;

  return (
    <div className="space-y-6">
      <SectionHeader eyebrow="Get investment" title="Find the money to grow">
        Investor introductions, loans, grants, crowdfunding and honest feedback on whether you are ready. Tell us how much you need and what it is for; we do
        the searching and the introductions.
      </SectionHeader>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <div className={card}>
            <Banner tone="info">
              Not sure what kind of funding fits, or don’t have a pitch deck? Pick <strong>“Not sure yet — need advice”</strong> and give a rough amount. A
              rough answer is much better than no request.
            </Banner>
            <div className="mt-6">
              <RequestComposer
                type="funding"
                details={d}
                inactive={inactive}
                submitLabel="Help me raise this"
                onSent={() => {
                  setD({ currency: d.currency });
                  onChanged();
                }}
              >
                <FundingForm d={d} set={(k, v) => setD({ ...d, [k]: v })} />
              </RequestComposer>
            </div>
          </div>
          <RequestList title="Your funding requests" requests={mine} onChanged={onChanged} empty="No funding requests yet." />
        </div>

        <div className="space-y-4">
          <Aside title="How it works">
            <Steps
              steps={[
                { title: 'You tell us the basics', body: 'How much, what for, and how the business is doing. Numbers help, but rough is fine.' },
                { title: 'We review your readiness', body: 'And tell you honestly what investors or lenders will ask about.' },
                { title: 'We match you', body: 'Investors, lenders, grant programs or crowdfunding that fit your size and sector.' },
                { title: 'We introduce you', body: 'By email, usually with a call to prepare you first.' },
              ]}
            />
          </Aside>
          <Aside title="Which funding fits?">
            <dl className="space-y-2">
              {FUNDING_GUIDE.map((f) => (
                <div key={f.type}>
                  <dt className="font-medium text-gray-900">{f.type}</dt>
                  <dd className="text-gray-600">{f.body}</dd>
                </div>
              ))}
            </dl>
          </Aside>
          <Aside title="Good to have ready" tone="amber">
            <ul className="list-disc space-y-1 pl-4">
              <li>Your monthly revenue for the last 6–12 months</li>
              <li>How you will spend the money, roughly in %</li>
              <li>A pitch deck or one-page plan, if you have one</li>
            </ul>
            <p className="mt-2">
              No deck yet?{' '}
              <button type="button" onClick={() => go('ask')} className="font-semibold text-primary-700 underline">
                Ask us to help you make one
              </button>
              . Also watch your weekly picks: they include pitch events and investor programs.
            </p>
          </Aside>
        </div>
      </div>
    </div>
  );
}

/* ─── Ask us anything (other help or a suggestion) ───────────── */
const ASK_EXAMPLES: { topic: (typeof OTHER_TOPICS)[number]; subject: string }[] = [
  { topic: 'Marketing & social media', subject: 'Review my Instagram and tell me what to fix' },
  { topic: 'Website or online store', subject: 'Build a basic website for my business' },
  { topic: 'Branding & design', subject: 'A new logo and menu / price list design' },
  { topic: 'Legal, permits & licences', subject: 'Which permits (NIB, halal, PIRT…) do I need?' },
  { topic: 'SOPs & operations', subject: 'Write an SOP for opening and closing the shop' },
  { topic: 'Finance, tax & bookkeeping', subject: 'Set up a simple bookkeeping sheet' },
  { topic: 'AI & digital tools', subject: 'Show me how to use AI to answer customer chats' },
  { topic: '1:1 mentoring / consultation', subject: 'A 30-minute call about pricing' },
];

function AskSection({ inactive, requests, onChanged }: { inactive: boolean; requests: HelpRequest[] | null; onChanged: () => void }) {
  const [d, setD] = useState<OtherDetails>({ kind: 'help', urgency: URGENCIES[0], contact_method: 'Email' });
  const suggestion = d.kind === 'suggestion';
  const mine = requests?.filter((r) => r.type === 'other') ?? null;
  const on = (k: keyof OtherDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value });

  return (
    <div className="space-y-6">
      <SectionHeader eyebrow="Ask us anything" title={suggestion ? 'Tell us what support you want' : 'Whatever you need, just ask'}>
        {suggestion ? (
          <>
            This program should work the way <em>you</em> need it to. Tell us what is missing, what would make it worth far more than you pay, what annoyed
            you, or the help you wish existed. We read every suggestion and build what members ask for.
          </>
        ) : (
          <>
            You run the business; our job is to make that easier. Anything slowing you down, big or small, on this list or not: send it. If we can’t do it
            ourselves, we will find someone who can, and every message gets a personal reply. There is no limit and no such thing as a silly question.
          </>
        )}
      </SectionHeader>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <div className={card}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {OTHER_KINDS.map((k) => (
                <button
                  type="button"
                  key={k.value}
                  onClick={() => setD({ ...d, kind: k.value })}
                  className={`rounded-xl border px-4 py-3 text-left text-sm transition ${d.kind === k.value ? 'border-primary-600 bg-primary-50 ring-2 ring-primary-500/20' : 'border-gray-200 bg-white hover:border-gray-300'}`}
                >
                  <span className="block font-semibold text-gray-900">{k.label}</span>
                  <span className="mt-0.5 block text-xs text-gray-500">{k.hint}</span>
                </button>
              ))}
            </div>

            <div className="mt-6">
              <RequestComposer
                type="other"
                details={d}
                inactive={inactive}
                submitLabel={suggestion ? 'Send my suggestion' : 'Send to the team'}
                onSent={() => {
                  setD({ kind: d.kind, urgency: URGENCIES[0], contact_method: d.contact_method });
                  onChanged();
                }}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <span className={label}>{suggestion ? 'What is it about?' : 'What do you need help with?'}</span>
                    <div className="flex flex-wrap gap-2">
                      {OTHER_TOPICS.map((t) => (
                        <button
                          type="button"
                          key={t}
                          onClick={() => setD({ ...d, topic: d.topic === t ? '' : t })}
                          className={`rounded-full border px-3 py-1.5 text-sm transition ${d.topic === t ? 'border-primary-600 bg-primary-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'}`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <Field title="In one line" hint={suggestion ? 'e.g. Monthly group calls with other owners in my industry' : 'e.g. Help me get more customers from Instagram'}>
                      <input className={input} value={d.subject || ''} onChange={on('subject')} maxLength={150} />
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field
                      title={suggestion ? 'Your suggestion' : 'Tell us more'}
                      required
                      hint={suggestion ? 'What should we offer or change, and how would it help your business?' : 'What is going on, and what would “solved” look like for you? Write it however you like.'}
                    >
                      <textarea className={input} rows={5} value={d.message || ''} onChange={on('message')} maxLength={4000} />
                    </Field>
                  </div>
                  {!suggestion && (
                    <div className="sm:col-span-2">
                      <Field title="Anything you already tried? (optional)">
                        <textarea className={input} rows={2} value={d.tried || ''} onChange={on('tried')} maxLength={2000} />
                      </Field>
                    </div>
                  )}
                  {!suggestion && (
                    <Field title="How soon?">
                      <select className={input} value={d.urgency || ''} onChange={on('urgency')}>
                        {URGENCIES.map((u) => (
                          <option key={u}>{u}</option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <Field title="Best way to reach you">
                    <select className={input} value={d.contact_method || ''} onChange={on('contact_method')}>
                      {CONTACT_METHODS.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              </RequestComposer>
            </div>
          </div>
          <RequestList
            title="Your messages to us"
            requests={mine}
            onChanged={onChanged}
            empty="Nothing yet. Go on, ask us for something: that is what we are here for."
          />
        </div>

        <div className="space-y-4">
          {suggestion ? (
            <Aside title="Ideas we would love to hear" tone="indigo">
              <ul className="list-disc space-y-1 pl-4">
                <li>Support you expected and did not find</li>
                <li>Events, courses or investors you want more of</li>
                <li>Tools, templates or services that would save you time</li>
                <li>Anything in the program that felt slow or confusing</li>
                <li>What would make you recommend us to a friend</li>
              </ul>
            </Aside>
          ) : (
            <Aside title="Things members ask us for" tone="indigo">
              <p className="mb-2 text-gray-600">Tap one to start from it:</p>
              <div className="flex flex-col gap-1.5">
                {ASK_EXAMPLES.map((e) => (
                  <button
                    type="button"
                    key={e.subject}
                    onClick={() => setD({ ...d, kind: 'help', topic: e.topic, subject: e.subject })}
                    className="rounded-lg bg-white/70 px-3 py-2 text-left text-sm text-indigo-900 transition hover:bg-white"
                  >
                    {e.subject}
                  </button>
                ))}
              </div>
            </Aside>
          )}
          <Aside title="What happens next">
            <Steps
              steps={[
                { title: 'A real person reads it', body: 'Usually within a few days, faster if you mark it urgent.' },
                { title: 'We do it, or find who can', body: 'Our team, the community, or a trusted partner.' },
                { title: 'You hear from us', body: 'By email (or your chosen channel). Check Spam if it is quiet.' },
              ]}
            />
          </Aside>
        </div>
      </div>
    </div>
  );
}

/* ─── Emails & community ─────────────────────────────────────── */
function EmailsSection({ state, userEmail, onChanged, go }: { state: ProgramState; userEmail: string; onChanged: () => void; go: (s: SupportSection) => void }) {
  const [saving, setSaving] = useState(false);
  const optOut = state.participant?.email_opt_out;
  const sched = state.emailSchedule;

  const toggle = async () => {
    setSaving(true);
    await fetch('/api/program/me', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email_opt_out: !optOut }),
    });
    setSaving(false);
    onChanged();
  };

  const every = (n: number) => (n <= 1 ? 'every day' : `every ${n} days`);

  return (
    <div className="space-y-6">
      <SectionHeader eyebrow="Emails & community" title="Make sure our emails reach you">
        Most of the program arrives by email: your lessons, your weekly picks and our replies to your requests. New senders often land in Spam or
        Promotions, so please take one minute to check.
      </SectionHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h3 className="text-lg font-semibold text-gray-900">What we send, and where</h3>
          <p className="mt-1 text-sm text-gray-600">
            All emails go to <strong className="break-all text-gray-900">{userEmail}</strong>.
          </p>
          <ul className="mt-4 space-y-2 text-sm text-gray-700">
            <li>
              <strong>Welcome email</strong> right after you join, with the Discord invite
            </li>
            <li>
              <strong>Leadership lesson</strong> {sched ? every(sched.lessonEveryDays) : 'regularly'}
            </li>
            <li>
              <strong>Weekly picks</strong>: events, investors, courses and communities matched to your profile, {sched ? every(sched.digestEveryDays) : 'every week'}
            </li>
            <li>
              <strong>Replies to your requests</strong>, as soon as we have news
            </li>
          </ul>
          <div className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm">
            {state.lastEmail ? (
              <>
                <span className="text-gray-500">Our last email to you:</span>
                <p className="mt-0.5 font-medium text-gray-900">“{state.lastEmail.subject}”</p>
                <p className="text-xs text-gray-500">
                  sent {new Date(state.lastEmail.sent_at).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}. Search your inbox for this
                  subject.
                </p>
              </>
            ) : (
              <span className="text-gray-600">
                {sched?.paused || optOut
                  ? 'Emails are not being sent right now.'
                  : state.profileComplete
                    ? 'Your first email is on its way: it usually arrives within a day.'
                    : 'Your first email goes out within a day. Completing your business profile makes it much more useful.'}
              </span>
            )}
          </div>
        </section>

        <section className={`${card} border-amber-200 bg-amber-50`}>
          <h3 className="text-lg font-semibold text-amber-900">Can’t find our emails?</h3>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-amber-900/90">
            <li>
              Search your inbox for <strong>“Business Support Program”</strong> or <strong>“InstructJet”</strong>.
            </li>
            <li>
              Check <strong>Spam / Junk</strong>, and in Gmail the <strong>Promotions</strong> and <strong>Updates</strong> tabs.
            </li>
            <li>
              Found one? Open it and click <strong>“Not spam”</strong> (Gmail) or <strong>“Not junk”</strong> (Outlook). In Gmail you can also drag it to
              Primary and choose “Do this for future messages”.
            </li>
            <li>Add the sender to your contacts so future emails go straight to your inbox.</li>
            <li>
              Still nothing after a day?{' '}
              <button type="button" onClick={() => go('ask')} className="font-semibold underline">
                Tell us
              </button>{' '}
              and we will sort it out.
            </li>
          </ol>
        </section>
      </div>

      <div className={`${card} border-indigo-100 bg-indigo-50`}>
        <h3 className="text-lg font-semibold text-indigo-900">InstructJet Discord community</h3>
        <p className="mt-2 text-sm text-indigo-900/80">
          Mentoring, peer support, booking 1:1 consultations, getting your basic website built, and meeting other business owners all happen on Discord.
        </p>
        {state.discordUrl ? (
          <a
            href={state.discordUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => localStorage.setItem(DISCORD_KEY, '1')}
            className="mt-4 inline-flex rounded-full bg-[#5865F2] px-6 py-3 font-semibold text-white hover:opacity-90"
          >
            Join the Discord
          </a>
        ) : (
          <p className="mt-4 text-sm text-indigo-900/70">The invite link will appear here and in your welcome email.</p>
        )}
      </div>

      <div className={card}>
        <h3 className="text-lg font-semibold text-gray-900">Program emails on / off</h3>
        <p className="mt-2 text-sm text-gray-600">Lessons and weekly picks. Replies to your requests are always sent.</p>
        <div className="mt-4 flex items-center justify-between gap-4 rounded-xl bg-gray-50 px-4 py-3">
          <span className="text-sm text-gray-700">{optOut ? 'Emails are turned off' : 'Emails are on'}</span>
          <button
            onClick={toggle}
            disabled={saving}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${optOut ? 'bg-primary-600 text-white' : 'border border-gray-300 bg-white text-gray-700'} disabled:opacity-60`}
          >
            {optOut ? 'Turn on' : 'Turn off'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Start here ──────────────────────────────────────────────── */
const EMAILS_KEY = 'instructjet_bsp_emails_found';
const DISCORD_KEY = 'instructjet_bsp_discord_joined';

function useLocalFlag(key: string) {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(localStorage.getItem(key) === '1'), [key]);
  const set = (v: boolean) => {
    localStorage.setItem(key, v ? '1' : '0');
    setOn(v);
  };
  return [on, set] as const;
}

function StartSection({ state, requests, go }: { state: ProgramState; requests: HelpRequest[] | null; go: (s: SupportSection) => void }) {
  const [emailsFound, setEmailsFound] = useLocalFlag(EMAILS_KEY);
  const [discordJoined, setDiscordJoined] = useLocalFlag(DISCORD_KEY);
  const asked = (requests?.length || 0) > 0;
  const open = requests?.filter((r) => r.status === 'pending').length || 0;

  const steps: { done: boolean; title: string; body: string; action: React.ReactNode }[] = [
    {
      done: state.profileComplete,
      title: 'Tell us about your business',
      body: 'About 5 minutes. It decides which events, investors, courses and communities we send you.',
      action: (
        <button onClick={() => go('profile')} className="rounded-full bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700">
          {state.profileComplete ? 'Edit profile' : 'Fill in profile'}
        </button>
      ),
    },
    {
      done: emailsFound,
      title: 'Find our emails (check Spam!)',
      body: 'Our lessons, picks and replies come by email. New senders often land in Spam or Promotions.',
      action: (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => go('emails')} className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            How to check
          </button>
          <button onClick={() => setEmailsFound(!emailsFound)} className="rounded-full px-3 py-2 text-sm font-medium text-gray-500 hover:text-gray-800">
            {emailsFound ? 'Undo' : 'I found them ✓'}
          </button>
        </div>
      ),
    },
    {
      done: discordJoined,
      title: 'Join the Discord community',
      body: 'Mentoring, 1:1 consultations, your website and other business owners.',
      action: (
        <div className="flex flex-wrap gap-2">
          {state.discordUrl && (
            <a
              href={state.discordUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setDiscordJoined(true)}
              className="rounded-full bg-[#5865F2] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              Join Discord
            </a>
          )}
          <button onClick={() => setDiscordJoined(!discordJoined)} className="rounded-full px-3 py-2 text-sm font-medium text-gray-500 hover:text-gray-800">
            {discordJoined ? 'Undo' : 'I joined ✓'}
          </button>
        </div>
      ),
    },
    {
      done: asked,
      title: 'Ask us for your first thing',
      body: 'A helper, investors, a website, marketing advice, anything. This is what we are here for.',
      action: (
        <button onClick={() => go('ask')} className="rounded-full bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-black">
          Ask us anything
        </button>
      ),
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  const features: { id: SupportSection; title: string; body: string; cta: string }[] = [
    { id: 'helpers', title: 'Find helpers', body: 'Volunteers, interns, freelancers or staff. We find them; you choose.', cta: 'Request a helper' },
    { id: 'investment', title: 'Get investment', body: 'Investor intros, loans, grants and crowdfunding, plus honest feedback.', cta: 'Request funding' },
    { id: 'ask', title: 'Ask us anything', body: 'Marketing, a website, permits, SOPs, a 1:1 call… or tell us what support you want.', cta: 'Ask now' },
    { id: 'emails', title: 'Lessons & weekly picks', body: 'Delivered by email, matched to your profile. Learn how to make sure they arrive.', cta: 'Email guide' },
    { id: 'capstone', title: 'Capstone & Claude Cowork', body: 'After 3 months, show what you built and claim Claude Cowork.', cta: 'See capstone' },
    { id: 'profile', title: 'Business profile', body: 'Keep it up to date so everything we send fits your business.', cta: 'Open profile' },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-slate-950 p-6 text-white sm:p-8">
        <h2 className="text-2xl font-bold sm:text-3xl">We work for your business.</h2>
        <p className="mt-3 max-w-2xl text-slate-300">
          People, money, customers, a website, a permit, a second opinion: whatever you need, ask. Nothing is too small or too big, and if we can’t do it
          ourselves we will find someone who can. Start with the four steps below.
        </p>
        <button onClick={() => go('ask')} className="mt-5 rounded-full bg-amber-300 px-6 py-3 font-semibold text-slate-950 hover:bg-amber-200">
          Ask us for anything →
        </button>
        {open > 0 && <p className="mt-3 text-sm text-slate-400">We are working on {open} of your requests. Replies come by email.</p>}
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-gray-900">Getting started</h3>
          <span className="text-sm text-gray-500">
            {doneCount} of {steps.length} done
          </span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
          <div className="h-full rounded-full bg-primary-600 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>
        <ol className="mt-5 space-y-4">
          {steps.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-3 rounded-xl border border-gray-100 p-4 sm:flex-row sm:items-center">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${s.done ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600'}`}
              >
                {s.done ? '✓' : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`font-semibold ${s.done ? 'text-gray-500 line-through decoration-gray-300' : 'text-gray-900'}`}>{s.title}</p>
                <p className="text-sm text-gray-600">{s.body}</p>
              </div>
              <div className="shrink-0">{s.action}</div>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h3 className="text-lg font-semibold text-gray-900">Everything we can do for you</h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {features.map((f) => (
            <button
              key={f.id}
              onClick={() => go(f.id)}
              className="group rounded-2xl border border-gray-200 bg-white p-5 text-left shadow-sm transition hover:border-primary-300 hover:shadow"
            >
              <p className="font-semibold text-gray-900">{f.title}</p>
              <p className="mt-1 text-sm text-gray-600">{f.body}</p>
              <p className="mt-3 text-sm font-semibold text-primary-700 group-hover:underline">{f.cta} →</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ─── Page ─────────────────────────────────────────────────────── */
export default function BusinessSupportClient() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const section = resolveSection(params.get('tab'));
  const [state, setState] = useState<ProgramState | null>(null);
  const [requests, setRequests] = useState<HelpRequest[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [waitingForPayment, setWaitingForPayment] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/program/me', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as ProgramState;
    setState(data);
    return data;
  }, []);

  const loadRequests = useCallback(async () => {
    const res = await fetch('/api/program/requests', { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    setRequests(res.ok ? data.requests : []);
  }, []);

  const go = useCallback(
    (s: SupportSection) => {
      router.push(sectionHref(s), { scroll: false });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [router]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      window.location.href = '/login?next=' + encodeURIComponent(window.location.pathname + window.location.search);
      return;
    }
    let cancelled = false;
    const welcome = new URLSearchParams(window.location.search).get('welcome') === '1';
    (async () => {
      let data = await load();
      // Right after checkout the Paddle webhook may still be on its way
      if (welcome && !data?.participant) {
        setWaitingForPayment(true);
        for (let i = 0; i < 30 && !cancelled && !data?.participant; i++) {
          await new Promise((r) => setTimeout(r, 3000));
          data = await load();
        }
        if (!cancelled) setWaitingForPayment(false);
      }
      if (data?.participant) loadRequests();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, load, loadRequests]);

  if (authLoading || loading) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
        <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-primary-600" />
        <p className="text-gray-600">{waitingForPayment ? 'Confirming your payment… this can take up to a minute.' : 'Loading…'}</p>
      </div>
    );
  }

  if (!state?.participant) {
    return (
      <div className="flex flex-1 items-center justify-center px-4 py-20">
        <div className={`${card} max-w-lg text-center`}>
          <h1 className="text-2xl font-bold text-gray-900">You are not in the Business Support Program yet</h1>
          <p className="mt-3 text-gray-600">
            If you just paid, give it a minute and refresh this page. If it still does not show up, contact us and we will sort it out.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/business-program" className="rounded-full bg-primary-600 px-6 py-3 font-semibold text-white hover:bg-primary-700">
              See the program
            </Link>
            <Link href="/contact" className="rounded-full border border-gray-300 px-6 py-3 font-semibold text-gray-700 hover:bg-gray-50">
              Contact us
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const inactive = state.participant.status !== 'active';
  const badge: Partial<Record<SupportSection, string>> = {
    ...(state.profileComplete ? {} : { profile: 'To do' }),
    ...(state.capstoneUnlocked && (!state.capstone || state.capstone.status === 'draft') ? { capstone: 'Open' } : {}),
  };

  return (
    <div className="w-full flex-1 pb-16">
      <header className="border-b border-gray-200 bg-white px-4 py-5 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-600">Business Support Program</p>
            <h1 className="text-2xl font-bold text-gray-900">{state.profile.business_name || 'Your business support'}</h1>
            <p className="text-sm text-gray-500">
              Member since {new Date(state.participant.subscribed_at).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
          </div>
          {section !== 'ask' && (
            <button onClick={() => go('ask')} className="rounded-full bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-black">
              Ask us anything
            </button>
          )}
        </div>
      </header>

      {/* Phones: the app sidebar is hidden, so the sections get their own switcher */}
      <nav className="sticky top-[7.25rem] z-20 flex gap-1 overflow-x-auto border-b border-gray-200 bg-gray-50/95 px-4 py-2 backdrop-blur md:hidden">
        {SUPPORT_SECTIONS.map((s) => (
          <button
            key={s.id}
            onClick={() => go(s.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${section === s.id ? 'bg-gray-900 text-white' : 'bg-white text-gray-700'}`}
          >
            {s.label}
            {badge[s.id] && <span className="rounded-full bg-primary-500 px-1.5 text-[10px] uppercase text-white">{badge[s.id]}</span>}
          </button>
        ))}
      </nav>

      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        <div className="space-y-3">
          {inactive && <Banner tone="warn">Your program membership is {state.participant.status}. Emails are paused and requests and the capstone are read-only.</Banner>}
          {!state.profileComplete && !inactive && section !== 'profile' && (
            <Banner tone="info">
              Start here: tell us about your business so we can match opportunities to you.{' '}
              <button onClick={() => go('profile')} className="font-semibold underline">
                Complete your profile
              </button>
            </Banner>
          )}
        </div>

        <div className="mt-6">
          {section === 'start' && <StartSection state={state} requests={requests} go={go} />}
          {section === 'profile' && (
            <div className="space-y-6">
              <SectionHeader eyebrow="Business profile" title="Tell us about your business">
                About 5 minutes. Only the fields marked * are needed; the rest make our matches better. You can save and come back anytime.
              </SectionHeader>
              <ProfileForm
                initial={state.profile}
                onSaved={(complete, profile) => setState({ ...state, profile, profileComplete: complete })}
                onNext={() => go('ask')}
              />
            </div>
          )}
          {section === 'helpers' && <HelpersSection inactive={inactive} requests={requests} onChanged={loadRequests} />}
          {section === 'investment' && <InvestmentSection inactive={inactive} requests={requests} onChanged={loadRequests} go={go} />}
          {section === 'ask' && <AskSection inactive={inactive} requests={requests} onChanged={loadRequests} />}
          {section === 'emails' && <EmailsSection state={state} userEmail={user?.email || ''} onChanged={load} go={go} />}
          {section === 'capstone' && <CapstoneSection key={state.capstone?.status || 'new'} state={state} onChanged={load} />}
        </div>
      </div>
    </div>
  );
}
