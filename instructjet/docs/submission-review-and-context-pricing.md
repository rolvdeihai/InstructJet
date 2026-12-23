# Submission review (video, image vision) & guide-chat context pricing

Written 2026-12-23. Covers the research, the pricing decisions, how it is
built, setup, and known gaps. Read this before changing video/image review,
token prices for AI features, or the guide chat's context handling.

---

## 1. What was built (summary)

| Feature | What it does | Cost (InstructJet tokens) | Who pays |
|---|---|---|---|
| **Video submissions: Standard** | Worker pastes a Google Drive link (≤10 min, ≤1 GB). Gemini hears all audio and reads one sharp frame every 5 s (slides, screens). | **400 / min** | Guide budget (creator) |
| **Video submissions: Detailed** | Same, one sharp frame every 2 s on a stronger model. For designs, landing pages, spreadsheets, code. | **1,300 / min** | Guide budget (creator) |
| **Image review: AI vision** | Gemini looks at the submitted images themselves instead of OCR. | **2,000 / submission + 100 per extra image** | Guide budget (creator) |
| Image review: text reading | Old behaviour (Tesseract OCR → DeepSeek). | Free | — |
| **Guide chat context limit** | 1,000 tokens/message up to 16k context; beyond that the user must unlock extra 16k blocks (+1,000/message each) or start a fresh conversation. Hard cap 96k. | 1,000 + 1,000 per extra block (+1,000 per continuation call) | Creator |

Settings are per guide (`guides.video_review_mode`, `guides.image_review_mode`),
chosen in Create → Step 2 and on the Edit page. Defaults: video `off`, images `ocr`.

---

## 2. Pricing basis and margins

**Revenue per token:** $5 = 250,000 tokens; Premium $19/mo = 1,000,000 tokens.
After payment fees (~5% + $0.50), **1,000 tokens ≈ $0.017** of income.
(Note: the weekly challenge's "$5 deposit = 5,000 tokens" rule is unrelated to
the real token price.)

**Existing features' margins** (DeepSeek at $0.14/$0.28 per 1M in/out, cautious
case $0.30/$1.20; Exa + Tavily for web search):

| Feature | Tokens | Income | AI cost | Gross margin |
|---|---|---|---|---|
| Worker consultation | 1,000 | $0.017 | $0.0014–0.0036 | 79–92% |
| Quiz grading | 1,000 | $0.017 | $0.001–0.003 | 82–94% |
| Quiz generation | 2,000 | $0.034 | $0.002–0.006 | 82–94% |
| Web search | 3,000 | $0.051 | ~$0.015–0.025 | ~50–70% |
| Guide chat (normal) | 1,000 | $0.017 | $0.003–0.011 | 35–80% |
| Guide chat (long guide, 30k in / 16k out) | 1,000 | $0.017 | $0.009–0.028 | can be negative → fixed by context tiers + continuation charge |

**Decision (user):** core AI features sit at ~80–90% margin, but **50–75% is
acceptable for video/image review** so customers are not put off. Prices were set
at ~60%.

**Formula for new AI features:**
`tokens = API cost (incl. ~20% retry buffer) ÷ (1 − target margin) ÷ $0.000017`

**Plan capacity at these prices:** Premium (1M/mo) ≈ 250 ten-minute Standard
videos, or 76 Detailed, or ~450 AI-vision submissions.

---

## 3. Gemini research notes (as of 2026-12-23)

Sources: ai.google.dev/gemini-api/docs/pricing, /video-understanding, /files,
/file-input-methods, /media-resolution (now redirect to aistudio.google.com/docs/...).

**Prices used** (paid tier, per 1M tokens, standard; batch is 50% off):

| Model (ID) | Status | Input text/image/video | Audio input | Output (incl. thinking) |
|---|---|---|---|---|
| `gemini-3.1-flash-lite` | Stable | $0.25 | $0.50 | $1.50 |
| `gemini-3-flash-preview` | Preview | $0.50 | $1.00 | $3.00 |
| `gemini-3.1-pro-preview` | Preview | $2.00 (≤200k) | — | $12.00 |
| `gemini-3.6-flash` / `gemini-3.8-flash` | Stable | $0.75 → **$1.50 from 2027-01-01** | | $3.75 → **$7.50** |

Avoid 3.6/3.8 Flash for reviews: their prices double on Jan 1, 2027.

**Media tokens (Gemini 3):** video frame 70 tokens (low/default) or 280 (high);
image 1,120 (high); audio 25 tokens/s. Default sampling is 1 frame/s; custom fps
(0, 24]; clipping via start/end offset (billed only for the clip). 1M-context
models handle ~3 h of video at low resolution.

**Cost per 10-minute video** (600 s, ~8k prompt tokens, ~3–4k output):

| Mode | Setting | Gemini tokens | Cost | With 20% buffer |
|---|---|---|---|---|
| Standard | Flash-Lite, high res, 0.2 fps | (0.2×280 + 25) × 600 ≈ 49k + 8k | ~$0.022 | ~$0.027 |
| Detailed | 3 Flash, high res, 0.5 fps | (0.5×280 + 25) × 600 ≈ 99k + 8k | ~$0.073 | ~$0.088 |

A separate low-res 1 fps "Visual" mode was considered; on Gemini 3 its cost is
almost the same as Detailed, so it was dropped.

**Input methods:**
- Files API: free, 2 GB/file, 20 GB/project, files deleted after 48 h. Used for videos.
- Inline data: ≤100 MB per request. Used for images.
- External HTTPS URLs: only 15 MB/file. Not usable for video.
- YouTube URLs: public videos only (not unlisted/private), so not useful for internal work.
- **Google Drive links are not supported directly**, so the server fetches the
  file from Drive and streams it to the Files API.

**Privacy:** the free tier's content is used by Google to improve products. The
Gemini key must be on a **billing-enabled (paid) project**.

**API surface caveat:** the docs now centre on the new *Interactions API*
(`/v1beta/interactions`). This code uses the long-standing `generateContent` REST
format (`fileData`, `videoMetadata.fps/endOffset`, `generationConfig.mediaResolution`,
`thinkingConfig.thinkingLevel`, `responseMimeType`). That format came from prior
knowledge, not the current docs. **If a first real call returns 400, check these
field names first.** Gemini 3.5+ models reject `temperature`/`top_p`/`top_k`; none
are sent.

**Capability notes (what "good enough" means):**
- Audio is always full quality, so narrated videos are understood well in any mode.
- Low-res frames can't reliably read small text; that is why Standard uses
  high-res frames at a low frame rate, and Detailed uses high res at 0.5 fps.
- One frame every few seconds misses very fast actions; fine for step-by-step demos.
- No mode can prove a video is recent or genuine, or check precise measurements.
  Keep the owner's approval step.
- Reviews must cite `[MM:SS]` timestamps and say "not observed" rather than guess.

---

## 4. Why Google Drive links (not uploads)

The user is **not on Supabase Pro yet**: the free plan caps files at 50 MB, which
holds only ~3–5 min of 720p. Drive links also avoid Supabase storage and egress
costs (~$0.01–0.03/video), and the Drive API reports the video length up front,
so we can reject >10 min and quote the cost before downloading.

Requirement: the worker shares the file as **"Anyone with the link" (Viewer)**.
The server reads it with a plain API key. Private sharing would need a service
account; that is not built.

---

## 5. How it works (code map)

### Video review flow
`src/components/WorkerChat.tsx` → **🎬 Submit Video** button (only if the guide's
`video_review_mode != 'off'`) → modal (Drive link + name/email) →
`POST /api/analyze-video` → the existing confirmation modal → confirm calls
`/api/analyze-media` with the `mediaId`, which **reuses the saved evaluation** (no
second download or charge).

`src/app/api/analyze-video/route.ts` (`maxDuration = 300`):
1. Load the guide; mode must be `standard` or `detailed`; keys must be configured.
2. `parseDriveFileId` → `getDriveFileMeta` (type, size, `videoMediaMetadata.durationMillis`).
3. Reject non-video files, >1 GB, or >10:05. If Drive reports no length yet,
   **review the first 10 min and bill 10 min**.
4. `canChargeGuide` (guide budget cap + creator balance) **before** any paid work.
5. Stream Drive → Gemini Files API (`duplex: 'half'`, never held in memory) →
   poll until `ACTIVE`.
6. `generateContent` with `videoMetadata { fps, endOffset: '600s' }`, media
   resolution and `thinkingLevel: 'low'`, retried and falling back across models
   (see "Overload handling" below) within the route's time budget.
7. On a usable review: `chargeGuide(..., 'video_review', { gemini_usage, ... })`,
   insert a `media_uploads` row (`file_type 'video'`, `file_url` = Drive link,
   `approval_status 'pending'`, evaluation in `ai_score`/`ai_comment`).
8. Always delete the Gemini file in `finally`. Failures return "No tokens were used".

### Overload handling (retries + model fallback)
Gemini returns `503 UNAVAILABLE "high demand"` when Google's servers for a model
are overloaded. That is capacity, not your quota (quota is `429
RESOURCE_EXHAUSTED`). The paid tier makes it rarer but doesn't prevent it;
**preview** models are throttled first. A "Priority" tier (~1.8× price) exists
but isn't needed at this volume.

`generateGeminiJson` (`src/lib/gemini.ts`) takes an ordered `models` list:
- Each model is retried on 429 / 5xx / network errors after waits of 5 s, 15 s and 30 s.
- A per-call timeout, a 400 or other non-retriable errors skip to the next model.
- It never starts a call with less than 25 s left before `deadline`. The video
  route uses `maxDuration − 15 s`; image vision uses 150 s, so the free OCR
  fallback still has time.
- If everything was overloaded it throws `GeminiError` with status 503. The video
  route then tells the worker "very busy, try again in a few minutes (no tokens
  used)".
- Only the review call is retried. The uploaded video stays on the Files API, so
  nothing is downloaded again.

Model chains (`src/lib/review-pricing.ts`):
- Standard: `gemini-3.1-flash-lite` → `gemini-3.5-flash-lite`
- Detailed and image vision: `gemini-3-flash-preview` → `gemini-3.6-flash` → `gemini-3.5-flash-lite`

`thinkingLevel` is set only where the model's levels are confirmed. Charge
metadata records `model`, `fallback` and `gemini_attempts`. Cost caveat: from
2027-01-01 a Detailed review that falls back to 3.6 Flash costs ~$0.20 against
~$0.22 of income (break-even). Watch how often `fallback: true` appears.

### Image vision
`src/app/api/analyze-media/route.ts`: the guide (incl. `image_review_mode`) is now
fetched **before** files are processed. In `vision` mode, images (≤15 MB each) are
kept as pixels and sent inline to Gemini 3 Flash with any document text. Charged
via `chargeGuide(..., 'image_vision_review')`. **If the budget is too low or Gemini
fails, it falls back to OCR + DeepSeek (free).** This applies to submissions and
single-file consultations. Guide-creation attachments (`handleBase64`) still use OCR.

Also fixed: uploaded video *files* (Supabase) used to send unreadable binary data
to DeepSeek. They are now skipped with a note for the reviewer to watch them.

### Guide chat context limit
- `src/lib/chat-context.ts`: constants and `estimateTokens` (≈ chars/4),
  `contextBlocksNeeded`, `messageCostForContext`.
- `src/app/api/chat/route.ts`: measures what each request actually sends (prompt
  overhead + team profile + history + message + the guide, except for `@guide`
  generation, which doesn't receive it).
  - Over 96k → `413 { code: 'context_full' }`.
  - More blocks needed than the client's `contextUnlockedBlocks` →
    `409 { code: 'context_limit', blocks_needed, message_cost }`.
  - Otherwise charges `message_cost + continuations × 1,000` and returns the
    `context_tokens` / `context_allowance` / `tokens_charged` fields.
- `src/hooks/useGuideChat.ts`:
  - Estimates the context **before** web search or any paid call and shows the
    prompt early.
  - Keeps `contextUnlockedRef`; `unlockContext()` raises it and re-sends the
    waiting message. `freshConversation(sendPending)` resets the chat (the guide
    is kept) and can re-send it.
  - On a 409/413 the refused user message is removed from the history.
  - Long assistant messages (>3,000 chars, e.g. a full generated guide) are
    shortened in the history, because the guide is sent separately anyway.
- `src/components/ChatInterface.tsx`: the unlock / start-fresh banner, plus a
  context meter (shown above 60% of the included 16k).
- Anti-cheat: the size is measured on what is sent, **including the guide**, so
  publish → edit doesn't reset it. A fresh conversation legitimately shrinks it.

### Shared pieces
| File | Purpose |
|---|---|
| `src/lib/review-pricing.ts` | Modes, rates, models, fps/resolution, cost functions, Drive link parsing, `drivePreviewUrl`. **Change prices here.** |
| `src/lib/gemini.ts` | REST client: Files API upload/poll/delete, `generateGeminiJson`, shared review prompt + `normalizeReview`. |
| `src/lib/google-drive.ts` | Drive metadata + download stream with `GOOGLE_DRIVE_API_KEY`; friendly `DriveAccessError` messages. |
| `src/lib/guide-billing.ts` | `canChargeGuide` / `chargeGuide`: the guide budget cap plus the creator's balance (same rules as `/api/worker-chat`). |
| `src/components/SubmissionReviewSettings.tsx` | The two dropdowns with prices; used in `CreateGuideClient` (Step 2) and `EditGuideForm`. |
| `src/app/submissions/page.tsx` | Drive videos play in Drive's `/preview` iframe; "Download" opens Drive. |
| `supabase/migrations/20261223000000_submission_review_modes.sql` | Adds the two guide columns with check constraints. |

---

## 6. Setup checklist

1. **Migration:** `npm run supabase:push`, or run the SQL file in the Supabase SQL editor.
2. **Gemini key:** aistudio.google.com → Get API key → in a Google Cloud project
   **with billing enabled**. Restrict it to the *Generative Language API*. Env var:
   `GEMINI_API_KEY`.
3. **Drive key:**
   - console.cloud.google.com → APIs & Services → Library → enable **Google Drive API**.
   - Go to **https://console.cloud.google.com/apis/credentials** → **+ Create
     credentials → API key**. Don't use the "Help me choose" wizard, which only
     offers OAuth or service accounts.
   - Edit the key: Application restrictions **None** (serverless IPs change); API
     restrictions **Restrict key → Google Drive API**.
   - Env var: `GOOGLE_DRIVE_API_KEY`.
4. Add both env vars to `.env.local` **and** the hosting environment.
5. **Budget alert:** Cloud Console → Billing → Budgets & alerts (e.g. $20/mo).
6. **Function timeout:** `/api/analyze-video` needs up to 300 s on the hosting plan.
7. **Test:**
   - Upload a 2–3 min video to Drive and share it as "Anyone with the link".
   - Set a test guide to Standard and submit the video from the worker view.
   - Check `token_transactions` where `feature = 'video_review'`: `metadata.gemini_usage`
     has the real Gemini token counts. Compare them with section 3 and adjust the
     rates in `review-pricing.ts` if needed.

---

## 7. Known gaps / possible next steps

- **Not tested end to end** (no keys at build time). Type-check and lint pass.
  Pricing helpers were unit-checked by hand.
- Retry/fallback was tested with a mocked Gemini (503 → retry succeeds; 400 →
  next model; all overloaded → stops before the deadline with a 503). It hasn't
  been tested against the real API yet.
- **Synchronous processing:** download + Gemini processing + review must fit in
  300 s. If large videos time out, move to a background job (status
  `analyzing` + client polling).
- Charged at preview time: a worker who cancels the confirmation and resubmits is
  charged again (same as consultations).
- If web-search results push a message over the limit after the client's
  estimate, the unlock re-runs the search (charged again). Rare.
- Text/OCR submission grading is still free (it never called `deductTokens`).
- A long-guide continuation charge was added (+1,000), but the base guide-chat
  margin still depends on DeepSeek's actual price; check `token_transactions` vs
  the DeepSeek bill.
- The context unlock lives only in the client (per conversation); the server
  re-measures and refuses, so it can't be bypassed, only re-confirmed.
- Private Drive sharing (service account), a consultation-with-video flow, and
  the Gemini Interactions API migration are not built.
- The Drive videos stay in the worker's Drive; they can delete them after
  grading. The AI review and timestamps are saved in `media_uploads`.
