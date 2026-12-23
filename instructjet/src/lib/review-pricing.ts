// src/lib/review-pricing.ts
//
// Per-guide submission review settings and what they cost, in InstructJet
// tokens. Shared by the server routes (charging) and the UI (labels, quotes).
//
// Revenue basis: 250,000 tokens = $5 and 1,000,000 = $19/month, so after
// payment fees 1,000 tokens earn about $0.017. Prices below target roughly a
// 60% gross margin (the AI features in general sit around 80–90%).
//
// Gemini 3 media tokens: video frame 70 (low/default) or 280 (high) tokens,
// audio 25 tokens per second, image 1,120 tokens at high resolution.

export type VideoReviewMode = 'off' | 'standard' | 'detailed';

/**
 * Models to try in order: the first is the normal choice, the rest are
 * fallbacks used only when it is overloaded (503/429) after retries.
 * Stable models are preferred as fallbacks because preview models are the
 * first to be throttled. thinkingLevel is omitted where a model's supported
 * levels are unconfirmed, so its default is used.
 *
 * Fallback cost note: gemini-3.6-flash input/output prices double on
 * 2027-01-01 ($1.50 / $7.50 per 1M). A Detailed review that falls back to it
 * then costs ~$0.20 against ~$0.22 of income, so it is break-even, not a loss.
 */
export interface ReviewModelChoice {
  model: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
}
export type ImageReviewMode = 'ocr' | 'vision';

export const MAX_VIDEO_SECONDS = 600; // 10 minutes
export const MAX_VIDEO_BYTES = 1024 * 1024 * 1024; // 1 GB

export const VIDEO_MODES: Record<Exclude<VideoReviewMode, 'off'>, {
  label: string;
  description: string;
  tokensPerMinute: number;
  models: ReviewModelChoice[];
  fps: number;
  resolution: 'MEDIA_RESOLUTION_LOW' | 'MEDIA_RESOLUTION_HIGH';
}> = {
  // Full audio transcript + a sharp frame every 5 s for on-screen text.
  // ~81 Gemini tokens/s on Flash-Lite ≈ $0.027 per 10 min incl. 20% buffer.
  standard: {
    label: 'Standard: transcript + on-screen text every 5s',
    description: 'Hears everything said and reads slides/screens every 5 seconds. Best for presentations, walkthroughs and explained demos.',
    tokensPerMinute: 400,
    models: [
      { model: 'gemini-3.1-flash-lite', thinkingLevel: 'low' },
      { model: 'gemini-3.5-flash-lite' },
    ],
    fps: 0.2,
    resolution: 'MEDIA_RESOLUTION_HIGH',
  },
  // Sharp frame every 2 s on Gemini 3 Flash: reads small text and judges
  // layout. ~165 Gemini tokens/s ≈ $0.088 per 10 min incl. 20% buffer.
  detailed: {
    label: 'Detailed: full visual review',
    description: 'Looks closely at what is on screen (layout, design, small text). Best for designs, landing pages, spreadsheets and code.',
    tokensPerMinute: 1300,
    models: [
      { model: 'gemini-3-flash-preview', thinkingLevel: 'low' },
      { model: 'gemini-3.6-flash', thinkingLevel: 'low' },
      { model: 'gemini-3.5-flash-lite' },
    ],
    fps: 0.5,
    resolution: 'MEDIA_RESOLUTION_HIGH',
  },
};

export const IMAGE_MODES: Record<ImageReviewMode, { label: string; description: string }> = {
  ocr: {
    label: 'Text reading (free)',
    description: 'Reads the text in images. Good for documents, receipts and screenshots of text.',
  },
  vision: {
    label: 'AI vision',
    description: 'The AI looks at the images themselves: layout, design, photos of physical work.',
  },
};

// Gemini 3 Flash, ~9k input + ~3k output ≈ $0.014 for the first image
// (incl. buffer), +$0.0006 per extra image.
export const IMAGE_VISION_MODELS: ReviewModelChoice[] = [
  { model: 'gemini-3-flash-preview', thinkingLevel: 'low' },
  { model: 'gemini-3.6-flash', thinkingLevel: 'low' },
  { model: 'gemini-3.5-flash-lite' },
];
export const IMAGE_VISION_BASE_TOKENS = 2000;
export const IMAGE_VISION_PER_EXTRA_IMAGE = 100;

export function videoReviewCost(mode: Exclude<VideoReviewMode, 'off'>, durationSeconds: number): number {
  const minutes = Math.max(1, Math.ceil(Math.min(durationSeconds, MAX_VIDEO_SECONDS) / 60));
  return minutes * VIDEO_MODES[mode].tokensPerMinute;
}

export function imageVisionCost(imageCount: number): number {
  if (imageCount <= 0) return 0;
  return IMAGE_VISION_BASE_TOKENS + (imageCount - 1) * IMAGE_VISION_PER_EXTRA_IMAGE;
}

export function normalizeVideoMode(value: unknown): VideoReviewMode {
  return value === 'standard' || value === 'detailed' ? value : 'off';
}

export function normalizeImageMode(value: unknown): ImageReviewMode {
  return value === 'vision' ? 'vision' : 'ocr';
}

// ─── Google Drive links ────────────────────────────────────────────────────
// Accepts drive.google.com/file/d/ID/..., open?id=ID, uc?id=ID.
export function parseDriveFileId(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (!/(^|\.)drive\.google\.com$|(^|\.)docs\.google\.com$/.test(u.hostname)) return null;
    const pathMatch = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (pathMatch) return pathMatch[1];
    const id = u.searchParams.get('id');
    return id && /^[a-zA-Z0-9_-]{10,}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function isDriveUrl(url: string | null | undefined): boolean {
  return !!url && parseDriveFileId(url) !== null;
}

export function drivePreviewUrl(url: string): string | null {
  const id = parseDriveFileId(url);
  return id ? `https://drive.google.com/file/d/${id}/preview` : null;
}

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
