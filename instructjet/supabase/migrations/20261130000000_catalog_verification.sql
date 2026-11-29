-- Catalog quality: every scraped item now records where it was found, how it
-- was verified and a 1-5 quality score. `url` is the registration / join link.
alter table public.program_catalog
  add column if not exists source_url text,                 -- page the item was discovered on (if different from url)
  add column if not exists registration_deadline date,      -- apply / register by (investor events, programs)
  add column if not exists quality_score smallint
    check (quality_score is null or quality_score between 1 and 5),
  add column if not exists verified_at timestamptz,         -- last time the link was checked live
  add column if not exists verification_notes text;         -- how it was verified / why it is trusted
