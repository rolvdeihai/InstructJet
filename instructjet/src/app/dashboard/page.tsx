// src/app/dashboard/page.tsx

'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import ToolsLayout from '@/components/ToolsLayout';
import { supabase } from '@/lib/supabase-client';
import {
  PlusIcon,
  DocumentTextIcon,
  PhotoIcon,
  SparklesIcon,
  ChartBarIcon,
  EyeIcon,
  GlobeAltIcon,
  LockClosedIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  LightBulbIcon,
} from '@heroicons/react/24/outline';
import { CheckCircleIcon as CheckCircleSolid } from '@heroicons/react/24/solid';
import type { GuideInsightSummary } from '@/lib/team-insights';

interface TokenBalance {
  subscription_tokens: number;
  package_tokens: number;
  month_year: string | null;
}

type Guide = { id: string; title: string; slug: string; is_public: boolean; created_at: string; views: number | null };

type Status = 'pending' | 'approved' | 'rejected';
type Submission = {
  id: string;
  file_type: string;
  ai_score: { score?: number } | null;
  approval_status: Status;
  created_at: string;
  worker_name: string | null;
  worker_email: string | null;
  guide_id: string;
};

const STATUS_STYLES: Record<Status, string> = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-red-50 text-red-700',
};

function timeAgo(date: string) {
  const s = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return 'just now';
  const units: [number, string][] = [
    [60 * 60 * 24 * 365, 'y'],
    [60 * 60 * 24 * 30, 'mo'],
    [60 * 60 * 24 * 7, 'w'],
    [60 * 60 * 24, 'd'],
    [60 * 60, 'h'],
    [60, 'm'],
  ];
  for (const [secs, label] of units) if (s >= secs) return `${Math.floor(s / secs)}${label} ago`;
  return 'just now';
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/* ─── Building blocks ──────────────────────────────────────────── */
function Panel({ title, icon: Icon, href, linkLabel = 'View all', children }: {
  title: string;
  icon: typeof DocumentTextIcon;
  href?: string;
  linkLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-2xl border border-gray-200 bg-white">
      <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
        <h2 className="flex items-center gap-2 font-semibold text-gray-900">
          <Icon className="h-5 w-5 text-gray-400" />
          {title}
        </h2>
        {href && (
          <Link href={href} className="flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-700">
            {linkLabel} <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
      <div className="flex-1">{children}</div>
    </section>
  );
}

function PanelEmpty({ text, action }: { text: string; action?: React.ReactNode }) {
  return (
    <div className="px-5 py-10 text-center">
      <p className="text-sm text-gray-500">{text}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-5">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 animate-pulse rounded-lg bg-gray-100" />
      ))}
    </div>
  );
}

/* ─── Page ─────────────────────────────────────────────────────── */
export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [tokenBalance, setTokenBalance] = useState<TokenBalance | null>(null);
  const [guides, setGuides] = useState<Guide[] | null>(null);
  const [submissions, setSubmissions] = useState<Submission[] | null>(null);
  const [teamInsights, setTeamInsights] = useState<GuideInsightSummary[] | null>(null);
  const [insightThreshold, setInsightThreshold] = useState(5);

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    fetch('/api/user/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !cancelled && setTokenBalance(d?.tokenBalance ?? null))
      .catch((e) => console.error('Error fetching token balance:', e));

    fetch('/api/user/guides')
      .then((r) => (r.ok ? r.json() : { guides: [] }))
      .then((d) => !cancelled && setGuides(d.guides || []))
      .catch(() => !cancelled && setGuides([]));

    // Same query as the Work Submissions page
    (async () => {
      const { data: owned } = await supabase.from('guides').select('id').eq('user_id', user.id);
      const ids = (owned || []).map((g) => g.id);
      if (!ids.length) {
        if (!cancelled) setSubmissions([]);
        return;
      }
      const { data, error } = await supabase
        .from('media_uploads')
        .select('id, file_type, ai_score, approval_status, created_at, worker_name, worker_email, guide_id')
        .in('guide_id', ids)
        .order('created_at', { ascending: false });
      if (error) console.error(error);
      if (!cancelled) setSubmissions((data as Submission[]) || []);
    })();

    // Team insights are analyzed lazily here (no cron): guides that collected
    // enough new team questions/feedback get analyzed when the owner visits.
    (async () => {
      try {
        const res = await fetch('/api/team-insights/refresh', { method: 'POST', credentials: 'include' });
        if (!res.ok) throw new Error('Failed to refresh team insights');
        const data = await res.json();
        if (!cancelled) {
          setTeamInsights(data.guides);
          setInsightThreshold(data.threshold);
        }
      } catch (error) {
        console.error('Error refreshing team insights:', error);
        if (!cancelled) setTeamInsights([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const guideTitle = useMemo(() => new Map((guides || []).map((g) => [g.id, g.title])), [guides]);

  const stats = useMemo(() => {
    const subs = submissions || [];
    const scores = subs.map((s) => s.ai_score?.score).filter((n): n is number => typeof n === 'number');
    return {
      tokens: (tokenBalance?.subscription_tokens || 0) + (tokenBalance?.package_tokens || 0),
      guides: guides?.length ?? 0,
      public: guides?.filter((g) => g.is_public).length ?? 0,
      views: guides?.reduce((sum, g) => sum + (g.views || 0), 0) ?? 0,
      pending: subs.filter((s) => s.approval_status === 'pending').length,
      submissions: subs.length,
      avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      suggestions: (teamInsights || []).reduce((sum, g) => sum + g.pendingSuggestions, 0),
    };
  }, [tokenBalance, guides, submissions, teamInsights]);

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-xl">Loading...</div>
      </div>
    );
  }

  const firstName = (user.full_name || '').trim().split(/\s+/)[0] || user.email;
  const dataReady = guides !== null && submissions !== null;

  const checklist = [
    { done: stats.guides > 0, label: 'Create your first guide', href: '/create' },
    { done: stats.views > 0, label: 'Share a guide with your team', href: '/guides' },
    { done: stats.submissions > 0, label: 'Receive your first work submission', href: '/submissions' },
  ];
  const showChecklist = dataReady && checklist.some((c) => !c.done);

  const attention = [
    stats.pending > 0 && {
      href: '/submissions',
      icon: ClockIcon,
      text: `${stats.pending} submission${stats.pending > 1 ? 's' : ''} waiting for your review`,
      tone: 'border-amber-200 bg-amber-50 text-amber-800',
    },
    stats.suggestions > 0 && {
      href: '#insights',
      icon: LightBulbIcon,
      text: `${stats.suggestions} AI suggestion${stats.suggestions > 1 ? 's' : ''} to improve your guides`,
      tone: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    },
  ].filter(Boolean) as { href: string; icon: typeof ClockIcon; text: string; tone: string }[];

  const tiles = [
    {
      label: 'Tokens available',
      value: tokenBalance ? stats.tokens.toLocaleString() : '–',
      sub: tokenBalance
        ? `${tokenBalance.subscription_tokens.toLocaleString()} monthly · ${tokenBalance.package_tokens.toLocaleString()} package`
        : 'Loading…',
      href: '/settings',
      icon: SparklesIcon,
    },
    {
      label: 'Guides',
      value: guides ? stats.guides : '–',
      sub: guides ? `${stats.public} public · ${stats.guides - stats.public} private` : 'Loading…',
      href: '/guides',
      icon: DocumentTextIcon,
    },
    {
      label: 'Guide views',
      value: guides ? stats.views.toLocaleString() : '–',
      sub: 'Across all your guides',
      href: '/guides',
      icon: EyeIcon,
    },
    {
      label: 'Awaiting review',
      value: submissions ? stats.pending : '–',
      sub: submissions
        ? `${stats.submissions} submissions${stats.avgScore !== null ? ` · avg score ${stats.avgScore}` : ''}`
        : 'Loading…',
      href: '/submissions',
      icon: PhotoIcon,
    },
  ];

  return (
    <main className="min-h-screen bg-gray-50">
      <Navbar />
      <ToolsLayout>
        <div className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 pb-12 pt-8 sm:px-6">
          {/* Header */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm text-gray-500">{greeting()},</p>
              <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">{firstName}</h1>
            </div>
            <Link
              href="/create"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-primary-700"
            >
              <PlusIcon className="h-4 w-4" /> New guide
            </Link>
          </div>

          {/* Needs attention */}
          {attention.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row">
              {attention.map((a) => (
                <Link key={a.text} href={a.href} className={`flex flex-1 items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium transition hover:shadow-sm ${a.tone}`}>
                  <a.icon className="h-5 w-5 shrink-0" />
                  <span className="flex-1">{a.text}</span>
                  <ArrowRightIcon className="h-4 w-4 shrink-0" />
                </Link>
              ))}
            </div>
          )}

          {/* Stat tiles */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map((t) => (
              <Link key={t.label} href={t.href} className="group rounded-2xl border border-gray-200 bg-white p-4 transition hover:border-primary-200 hover:shadow-sm sm:p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-500">{t.label}</p>
                  <t.icon className="h-5 w-5 text-gray-300 transition group-hover:text-primary-500" />
                </div>
                <p className="mt-1 text-2xl font-bold text-gray-900 sm:text-3xl">{t.value}</p>
                <p className="mt-1 truncate text-xs text-gray-400">{t.sub}</p>
              </Link>
            ))}
          </div>

          {/* Getting started */}
          {showChecklist && (
            <section className="rounded-2xl border border-primary-100 bg-primary-50/50 p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-gray-900">Getting started</h2>
                <span className="text-sm text-gray-500">
                  {checklist.filter((c) => c.done).length} of {checklist.length} done
                </span>
              </div>
              <ul className="mt-3 grid gap-2 sm:grid-cols-3">
                {checklist.map((c) => (
                  <li key={c.label}>
                    <Link
                      href={c.href}
                      className={`flex items-center gap-2 rounded-xl border bg-white px-3 py-2.5 text-sm transition ${
                        c.done ? 'border-gray-100 text-gray-400 line-through' : 'border-gray-200 font-medium text-gray-800 hover:border-primary-300'
                      }`}
                    >
                      {c.done ? <CheckCircleSolid className="h-5 w-5 shrink-0 text-emerald-500" /> : <CheckCircleIcon className="h-5 w-5 shrink-0 text-gray-300" />}
                      {c.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Recent guides + submissions */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Recent guides" icon={DocumentTextIcon} href="/guides">
              {guides === null ? (
                <Skeleton />
              ) : guides.length === 0 ? (
                <PanelEmpty
                  text="You haven’t created any guides yet."
                  action={<Link href="/create" className="text-sm font-medium text-primary-600 hover:underline">Create your first guide</Link>}
                />
              ) : (
                <ul className="divide-y divide-gray-100">
                  {guides.slice(0, 5).map((g) => (
                    <li key={g.id}>
                      <Link href={`/guides/${g.slug}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-gray-50">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-gray-900">{g.title}</span>
                          <span className="mt-0.5 flex items-center gap-3 text-xs text-gray-500">
                            <span className="flex items-center gap-1">
                              {g.is_public ? <GlobeAltIcon className="h-3.5 w-3.5" /> : <LockClosedIcon className="h-3.5 w-3.5" />}
                              {g.is_public ? 'Public' : 'Private'}
                            </span>
                            <span className="flex items-center gap-1">
                              <EyeIcon className="h-3.5 w-3.5" /> {(g.views || 0).toLocaleString()}
                            </span>
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-gray-400">{timeAgo(g.created_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Recent submissions" icon={PhotoIcon} href="/submissions">
              {submissions === null ? (
                <Skeleton />
              ) : submissions.length === 0 ? (
                <PanelEmpty text="Work your team submits on your guides will show up here." />
              ) : (
                <ul className="divide-y divide-gray-100">
                  {submissions.slice(0, 5).map((s) => {
                    const score = s.ai_score?.score;
                    return (
                      <li key={s.id}>
                        <Link href="/submissions" className="flex items-center gap-3 px-5 py-3 transition hover:bg-gray-50">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-gray-900">
                              {s.worker_name || s.worker_email || 'Anonymous worker'}
                            </span>
                            <span className="block truncate text-xs text-gray-500">
                              {guideTitle.get(s.guide_id) || 'Guide'} · {timeAgo(s.created_at)}
                            </span>
                          </span>
                          {typeof score === 'number' && (
                            <span className="shrink-0 text-xs font-semibold text-gray-600">{score}/100</span>
                          )}
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[s.approval_status] || 'bg-gray-100 text-gray-600'}`}>
                            {s.approval_status}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>

          {/* Team insights */}
          <div id="insights" className="scroll-mt-24">
            <Panel title="Team insights" icon={ChartBarIcon}>
              <p className="px-5 pt-4 text-sm text-gray-500">
                How well your team understands each guide, based on their questions and feedback, with AI suggestions to improve it.
              </p>
              {teamInsights === null ? (
                <p className="flex items-center gap-2 px-5 py-6 text-sm text-gray-500">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-primary-500" />
                  Checking for new team activity…
                </p>
              ) : teamInsights.length === 0 ? (
                <p className="px-5 py-6 text-sm text-gray-600">
                  No team activity yet. Share a guide with your team. After {insightThreshold} questions or feedback, you&apos;ll see how well they understand it here.
                </p>
              ) : (
                <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
                  {teamInsights.map((g) => (
                    <Link
                      key={g.guideId}
                      href={`/insights/${g.guideId}`}
                      className="block rounded-xl border border-gray-200 p-4 transition hover:border-primary-200 hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="line-clamp-2 text-sm font-medium text-gray-900">{g.title}</h3>
                        {g.pendingSuggestions > 0 && (
                          <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                            {g.pendingSuggestions} suggestion{g.pendingSuggestions > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                      {g.comprehensionScore !== null ? (
                        <>
                          <p className="mt-3 text-sm text-gray-600">
                            <span className="text-2xl font-bold text-gray-900">{g.comprehensionScore}</span>
                            <span className="text-gray-400">/100</span> comprehension
                          </p>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
                            <div
                              className={`h-full rounded-full ${g.comprehensionScore >= 70 ? 'bg-emerald-500' : g.comprehensionScore >= 40 ? 'bg-amber-500' : 'bg-red-500'}`}
                              style={{ width: `${g.comprehensionScore}%` }}
                            />
                          </div>
                        </>
                      ) : (
                        <p className="mt-3 text-sm text-gray-500">Collecting signals…</p>
                      )}
                      <p className="mt-2 text-xs text-gray-500">
                        {g.totalSignals} questions &amp; feedback
                        {g.newSignals > 0 && ` · ${Math.min(g.newSignals, insightThreshold)}/${insightThreshold} new until next analysis`}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>
        <Footer />
      </ToolsLayout>
    </main>
  );
}
