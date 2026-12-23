// src/lib/gemini.ts
//
// Minimal Gemini API client (REST, generateContent + Files API) for
// multimodal submission reviews. Server-only: needs GEMINI_API_KEY, which must
// belong to a project with billing enabled. Free-tier content is used by
// Google to improve its products, which is not acceptable for customer work.

import { jsonrepair } from 'jsonrepair';

const API_BASE = 'https://generativelanguage.googleapis.com';

function apiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not configured');
  return key;
}

export function geminiConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY;
}

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | {
      fileData: { fileUri: string; mimeType: string };
      videoMetadata?: { fps?: number; startOffset?: string; endOffset?: string };
    };

export interface GeminiUsage {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}

// ─── Files API ─────────────────────────────────────────────────────────────

export interface GeminiFile {
  name: string; // "files/abc123"
  uri: string;
  mimeType: string;
  state?: 'PROCESSING' | 'ACTIVE' | 'FAILED' | string;
}

/**
 * Streams a file into the Files API (resumable upload, single chunk).
 * `body` can be a web ReadableStream (e.g. a fetch response body), so large
 * videos are never held in memory.
 */
export async function uploadFileToGemini(opts: {
  body: ReadableStream<Uint8Array> | Buffer;
  sizeBytes: number;
  mimeType: string;
  displayName: string;
}): Promise<GeminiFile> {
  const start = await fetch(`${API_BASE}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey(),
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(opts.sizeBytes),
      'X-Goog-Upload-Header-Content-Type': opts.mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: opts.displayName.slice(0, 120) } }),
  });
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!start.ok || !uploadUrl) {
    throw new Error(`Gemini upload could not start (${start.status}): ${await start.text()}`);
  }

  const upload = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(opts.sizeBytes),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: opts.body as any,
    // Required by Node's fetch for streaming request bodies.
    ...({ duplex: 'half' } as any),
  });
  if (!upload.ok) {
    throw new Error(`Gemini upload failed (${upload.status}): ${await upload.text()}`);
  }
  const data = await upload.json();
  return data.file as GeminiFile;
}

/** Waits until an uploaded video has been processed (state ACTIVE). */
export async function waitForGeminiFile(name: string, timeoutMs = 150_000): Promise<GeminiFile> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const res = await fetch(`${API_BASE}/v1beta/${name}`, { headers: { 'x-goog-api-key': apiKey() } });
    if (!res.ok) throw new Error(`Gemini file status failed (${res.status})`);
    const file = (await res.json()) as GeminiFile;
    if (file.state === 'ACTIVE') return file;
    if (file.state === 'FAILED') throw new Error('Gemini could not process this video');
    if (Date.now() > deadline) throw new Error('Gemini took too long to process the video');
    await new Promise(r => setTimeout(r, 3000));
  }
}

export async function deleteGeminiFile(name: string): Promise<void> {
  try {
    await fetch(`${API_BASE}/v1beta/${name}`, { method: 'DELETE', headers: { 'x-goog-api-key': apiKey() } });
  } catch (err) {
    console.error('[gemini] delete file failed (it expires after 48h anyway):', err);
  }
}

// ─── generateContent ───────────────────────────────────────────────────────

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

/** A model to try, with the thinking level it supports (omit to use its default). */
export interface GeminiModelChoice {
  model: string;
  thinkingLevel?: ThinkingLevel;
}

export class GeminiError extends Error {
  constructor(message: string, public status: number | null) {
    super(message);
  }
  /** Overloaded, rate limited or a transient server error: worth retrying. */
  get retriable(): boolean {
    return this.status === null || this.status === 429 || this.status >= 500;
  }
}

/** Waits before retry 1, 2 and 3 on the same model. */
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000];
/** Don't start a call with less time left than this before the deadline. */
const MIN_CALL_TIME_MS = 25_000;

/**
 * Runs a JSON-producing request, resilient to Gemini being overloaded:
 * each model is retried with backoff on 429/5xx/network errors, then the
 * next model in `models` is tried (e.g. a preview model falls back to a
 * stable one). Non-retriable errors (e.g. 400) skip straight to the next
 * model. Stops before `deadline` (epoch ms) so the route can still answer.
 */
export async function generateGeminiJson<T = any>(opts: {
  models: GeminiModelChoice[];
  systemInstruction: string;
  parts: GeminiPart[];
  mediaResolution?: 'MEDIA_RESOLUTION_LOW' | 'MEDIA_RESOLUTION_MEDIUM' | 'MEDIA_RESOLUTION_HIGH';
  maxOutputTokens?: number;
  /** Per-call timeout. */
  timeoutMs?: number;
  deadline?: number;
}): Promise<{ data: T | null; raw: string; usage: GeminiUsage; model: string; attempts: number }> {
  const deadline = opts.deadline ?? Date.now() + 10 * 60_000;
  const errors: GeminiError[] = [];
  let attempts = 0;

  for (const choice of opts.models) {
    for (let retry = 0; retry <= RETRY_DELAYS_MS.length; retry++) {
      const remaining = deadline - Date.now();
      if (remaining < MIN_CALL_TIME_MS) break;
      attempts++;
      try {
        const result = await callGenerateContent<T>(choice, opts, Math.min(opts.timeoutMs ?? 180_000, remaining - 5_000));
        if (errors.length) console.warn(`[gemini] Succeeded on ${choice.model} after ${errors.length} failed attempt(s)`);
        return { ...result, model: choice.model, attempts };
      } catch (err) {
        const gErr = err instanceof GeminiError
          ? err
          : new GeminiError(`Gemini request failed: ${(err as Error)?.message || err}`, (err as Error)?.name === 'TimeoutError' ? 504 : null);
        errors.push(gErr);
        console.warn(`[gemini] ${choice.model} attempt ${retry + 1} failed:`, gErr.message.slice(0, 200));
        // A per-call timeout means the request itself is too slow: retrying
        // the same model won't help, move on.
        if (!gErr.retriable || gErr.status === 504) break;
        const wait = RETRY_DELAYS_MS[retry];
        if (wait === undefined || deadline - Date.now() - wait < MIN_CALL_TIME_MS) break;
        await new Promise(r => setTimeout(r, wait));
      }
    }
    if (deadline - Date.now() < MIN_CALL_TIME_MS) break;
  }

  const last = errors[errors.length - 1];
  const overloaded = errors.length > 0 && errors.every(e => e.retriable);
  throw new GeminiError(
    overloaded
      ? `Gemini is overloaded (${errors.length} attempts): ${last?.message}`
      : last?.message || 'Gemini request failed',
    overloaded ? 503 : last?.status ?? null
  );
}

async function callGenerateContent<T>(
  choice: GeminiModelChoice,
  opts: { systemInstruction: string; parts: GeminiPart[]; mediaResolution?: string; maxOutputTokens?: number },
  timeoutMs: number
): Promise<{ data: T | null; raw: string; usage: GeminiUsage }> {
  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    maxOutputTokens: opts.maxOutputTokens ?? 4096,
  };
  if (opts.mediaResolution) generationConfig.mediaResolution = opts.mediaResolution;
  if (choice.thinkingLevel) generationConfig.thinkingConfig = { thinkingLevel: choice.thinkingLevel };

  const res = await fetch(`${API_BASE}/v1beta/models/${choice.model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': apiKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.systemInstruction }] },
      contents: [{ role: 'user', parts: opts.parts }],
      generationConfig,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new GeminiError(`Gemini error (${res.status}) on ${choice.model}: ${(await res.text()).slice(0, 500)}`, res.status);
  }
  const body = await res.json();
  const raw: string = (body.candidates?.[0]?.content?.parts || [])
    .filter((p: any) => typeof p.text === 'string' && !p.thought)
    .map((p: any) => p.text)
    .join('');
  return { data: parseJsonLoose<T>(raw), raw, usage: body.usageMetadata || {} };
}

function parseJsonLoose<T>(raw: string): T | null {
  let text = raw.trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (fenced) text = fenced[1].trim();
  try {
    return JSON.parse(text);
  } catch {
    try {
      const start = text.indexOf('{');
      return start === -1 ? null : JSON.parse(jsonrepair(text.slice(start)));
    } catch {
      return null;
    }
  }
}

// ─── Shared review prompt ──────────────────────────────────────────────────

export const REVIEW_JSON_SHAPE = `Output ONLY valid JSON:
{
  "score": <integer 0-100>,
  "comment": "<markdown evaluation with the sections below>"
}`;

export function reviewSystemPrompt(kind: 'video' | 'images', hasGuide: boolean): string {
  const evidence = kind === 'video'
    ? `For every point, cite the moment in the video as [MM:SS] (for example "[02:14] shows the finished report"). If a required step is not visible or audible anywhere, say "not observed" instead of guessing.`
    : `Refer to images by number (Image 1, Image 2...). If something required is not visible, say "not observed" instead of guessing.`;
  if (!hasGuide) {
    return `You review ${kind === 'video' ? 'a video' : 'images'} and give helpful, constructive feedback with a qualitative score (0-100).
${evidence}
${REVIEW_JSON_SHAPE}`;
  }
  return `You evaluate how well a worker followed a set of task instructions, using the ${kind === 'video' ? 'video' : 'images'} they submitted as evidence.
${evidence}
The "comment" must contain these sections:
1. ✅ **What was done correctly**
2. ❌ **Mistakes and errors** (specific errors, omissions, incorrect steps)
3. 💡 **Possible improvements** (concrete and actionable)
4. 📝 **Misunderstandings** of the instructions
5. 🎯 **Overall score** with a one-line justification
${kind === 'video' ? '6. 🎬 **Key moments**: a short list of [MM:SS] timestamps the reviewer should watch\n' : ''}Be constructive and specific; do not be overly harsh, but do not sugarcoat.
${REVIEW_JSON_SHAPE}`;
}

export function normalizeReview(data: any): { score: number; comment: string } | null {
  if (!data || typeof data.comment !== 'string') return null;
  const score = Number(data.score);
  return {
    score: Number.isFinite(score) ? Math.min(100, Math.max(0, Math.round(score))) : 50,
    comment: data.comment,
  };
}
