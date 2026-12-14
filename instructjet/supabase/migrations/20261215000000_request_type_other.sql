-- Business Support: a third request type, "other" — any other help a participant
-- needs, or a suggestion for support they wish the program offered.
-- details: { kind: 'help'|'suggestion', topic, subject, message, tried, urgency, contact_method, notes }
alter table public.program_requests drop constraint if exists program_requests_type_check;
alter table public.program_requests
  add constraint program_requests_type_check check (type in ('helper', 'funding', 'other'));
