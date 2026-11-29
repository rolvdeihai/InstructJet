-- Understanding check (Feynman-style quiz) on a shared guide.
-- Run after 20261027000000_signals_and_reminders.sql.

-- One quiz per guide. The AI drafts it; the owner reviews/edits, then publishes.
-- questions: [{ id, concept, section, question, expected_points: string[] }]
create table if not exists public.guide_quizzes (
  guide_id uuid primary key references public.guides(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'published')),
  questions jsonb not null default '[]'::jsonb,
  generated_at timestamptz not null default now(),
  published_at timestamptz,
  updated_at timestamptz not null default now()
);

-- One row per attempt by a team member.
-- answers: [{ question_id, question, concept, answer, score, verdict, feedback, misconception }]
create table if not exists public.guide_quiz_responses (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.guides(id) on delete cascade,
  session_id text,
  worker_name text not null,
  worker_email text,
  answers jsonb not null,
  overall_score integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists guide_quiz_responses_guide_idx
  on public.guide_quiz_responses (guide_id, created_at desc);

-- Quiz answers also feed the team insights analysis.
alter table public.guide_team_signals drop constraint if exists guide_team_signals_kind_check;
alter table public.guide_team_signals
  add constraint guide_team_signals_kind_check check (kind in ('question', 'feedback', 'submission', 'quiz'));

-- Only touched through API routes using the service role.
alter table public.guide_quizzes enable row level security;
alter table public.guide_quiz_responses enable row level security;
