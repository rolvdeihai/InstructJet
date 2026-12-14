-- Catalog lifecycle: instead of one 21-day TTL that switched everything off,
-- each item has a status. Only `fresh` items are sent; `is_active` is kept in
-- step with it (is_active = status = 'fresh') because emails and matching read it.
--   fresh        confirmed recently
--   needs_check  freshness window ran out / link looks broken: kept for review
--   expired      event over, deadline passed or link confirmed dead
--   hidden       switched off by the admin, never revived automatically
alter table public.program_catalog
  add column if not exists status text not null default 'fresh'
    check (status in ('fresh', 'needs_check', 'expired', 'hidden')),
  add column if not exists status_reason text,            -- why it got its current status
  add column if not exists status_changed_at timestamptz;

-- Backfill. Items switched off before this migration were mostly scraped items
-- that the old 21-day TTL expired while still live: put them in the review
-- queue rather than losing them. Manual inactive items were turned off by hand.
update public.program_catalog set status = case
    when is_active then 'fresh'
    when event_date < current_date then 'expired'
    when registration_deadline < current_date and event_date is null then 'expired'
    when source = 'manual' then 'hidden'
    else 'needs_check'
  end,
  status_reason = case
    when is_active then null
    when event_date < current_date then 'event date passed'
    when registration_deadline < current_date and event_date is null then 'deadline passed'
    when source = 'manual' then 'deactivated by admin'
    else 'deactivated before review statuses existed'
  end,
  status_changed_at = now()
where status_changed_at is null;

create index if not exists program_catalog_status_idx on public.program_catalog (status, type);

-- Freshness window per type (days since last confirmed). Defaults live in code
-- (DEFAULT_FRESH_DAYS); keys set here override them.
alter table public.program_settings
  add column if not exists catalog_fresh_days jsonb not null default '{}'::jsonb;
