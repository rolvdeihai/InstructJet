-- Per-guide submission review settings.
-- video_review_mode: whether workers can submit a video as a Google Drive link,
--   and how Gemini reviews it ('standard' = transcript + on-screen text every 5s,
--   'detailed' = full visual review). Charged per minute to the guide budget.
-- image_review_mode: 'ocr' = free text reading (Tesseract, the old behaviour),
--   'vision' = Gemini looks at the images (charged per submission).
alter table public.guides
  add column if not exists video_review_mode text not null default 'off',
  add column if not exists image_review_mode text not null default 'ocr';

alter table public.guides drop constraint if exists guides_video_review_mode_check;
alter table public.guides
  add constraint guides_video_review_mode_check check (video_review_mode in ('off', 'standard', 'detailed'));

alter table public.guides drop constraint if exists guides_image_review_mode_check;
alter table public.guides
  add constraint guides_image_review_mode_check check (image_review_mode in ('ocr', 'vision'));
