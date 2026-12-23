// app/api/analyze-video/route.ts
//
// Reviews a video submission shared as a Google Drive link:
//   1. read the Drive file's details (type, size, length) and quote the cost
//   2. check the guide budget and the creator's balance
//   3. stream the video from Drive into the Gemini Files API
//   4. have Gemini review it against the guide (timestamps as evidence)
//   5. charge the guide, save the result as a pending media_uploads row
// The worker then confirms through /api/analyze-media, which reuses the saved
// evaluation (no second download or charge).

export const runtime = 'nodejs';
export const maxDuration = 300;

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { canChargeGuide, chargeGuide } from '@/lib/guide-billing';
import { driveConfigured, DriveAccessError, getDriveFileMeta, openDriveDownload } from '@/lib/google-drive';
import {
  deleteGeminiFile,
  GeminiError,
  geminiConfigured,
  generateGeminiJson,
  normalizeReview,
  reviewSystemPrompt,
  uploadFileToGemini,
  waitForGeminiFile,
} from '@/lib/gemini';
import {
  formatDuration,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_SECONDS,
  normalizeVideoMode,
  parseDriveFileId,
  VIDEO_MODES,
  videoReviewCost,
} from '@/lib/review-pricing';

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

// Leave headroom under maxDuration so a failure can still be reported.
const ROUTE_BUDGET_MS = (maxDuration - 15) * 1000;

export async function POST(req: NextRequest) {
  const deadline = Date.now() + ROUTE_BUDGET_MS;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid request');
  }
  const { guideId, driveUrl, sessionId = null, workerName, workerEmail } = body || {};
  if (!guideId || typeof driveUrl !== 'string') return fail('guideId and driveUrl are required');
  if (!workerName?.trim() || !workerEmail?.trim()) return fail('Your name and email are required');

  const { data: guide } = await supabaseAdmin
    .from('guides')
    .select('id, title, content, video_review_mode')
    .eq('id', guideId)
    .maybeSingle();
  if (!guide) return fail('Guide not found', 404);

  const mode = normalizeVideoMode(guide.video_review_mode);
  if (mode === 'off') return fail('This guide does not accept video submissions.', 403);
  if (!geminiConfigured() || !driveConfigured()) {
    console.error('[analyze-video] GEMINI_API_KEY or GOOGLE_DRIVE_API_KEY missing');
    return fail('Video review is not available right now. Please submit files instead.', 503);
  }

  const fileId = parseDriveFileId(driveUrl);
  if (!fileId) {
    return fail('That does not look like a Google Drive file link. Open the video in Drive, click Share → Copy link, and paste it here.');
  }

  // ─── 1. File details + quote ──────────────────────────────────────────
  let meta;
  try {
    meta = await getDriveFileMeta(fileId);
  } catch (err) {
    if (err instanceof DriveAccessError) return fail(err.message, 400);
    throw err;
  }
  if (!meta.mimeType.startsWith('video/')) {
    return fail(`The linked file is not a video (${meta.mimeType}). Please link a video file such as .mp4 or .mov.`);
  }
  if (meta.sizeBytes && meta.sizeBytes > MAX_VIDEO_BYTES) {
    return fail(`This video is ${(meta.sizeBytes / 1024 / 1024 / 1024).toFixed(1)} GB. The limit is 1 GB; please export it at 720p or lower.`);
  }
  if (!meta.sizeBytes) return fail('Google Drive did not report the file size. Please try again in a minute.');
  if (meta.durationSeconds && meta.durationSeconds > MAX_VIDEO_SECONDS + 5) {
    return fail(`This video is ${formatDuration(meta.durationSeconds)} long. The limit is ${formatDuration(MAX_VIDEO_SECONDS)}; please trim it or split it into parts.`);
  }
  // Drive sometimes has not finished processing a fresh upload and reports no
  // length yet: review the first 10 minutes and bill them as 10 minutes.
  const billedSeconds = meta.durationSeconds ?? MAX_VIDEO_SECONDS;
  const cost = videoReviewCost(mode, billedSeconds);

  // ─── 2. Budget check before any paid work ───────────────────────────
  const check = await canChargeGuide(guideId, cost);
  if (!check.ok) return fail(check.error, 402);

  // ─── 3. Drive → Gemini Files API (streamed) ─────────────────────────
  const config = VIDEO_MODES[mode];
  let geminiFileName: string | null = null;
  try {
    const download = await openDriveDownload(fileId);
    const uploaded = await uploadFileToGemini({
      body: download.body!,
      sizeBytes: meta.sizeBytes,
      mimeType: meta.mimeType,
      displayName: `${guideId}-${meta.name}`,
    });
    geminiFileName = uploaded.name;
    const file = await waitForGeminiFile(uploaded.name);

    // ─── 4. Review ─────────────────────────────────────────────────────
    const hasGuide = !!guide.content;
    const howToWatch = mode === 'standard'
      ? 'You receive the full audio and one sharp frame every 5 seconds. Base the review on what the worker says and on the text and content visible on screen (slides, documents, apps).'
      : 'You receive the full audio and one sharp frame every 2 seconds. Examine the visual result closely: layout, design quality, readability and the details of what is shown on screen.';
    const prompt = hasGuide
      ? `Task Title: ${guide.title}\nTask Instructions:\n${guide.content}\n\n${howToWatch}\nThe video "${meta.name}" (${meta.durationSeconds ? formatDuration(meta.durationSeconds) : 'length unknown'}) is the worker's submission. Evaluate it against the instructions.`
      : `${howToWatch}\nReview the video "${meta.name}".`;

    const { data, usage, model: modelUsed, attempts } = await generateGeminiJson({
      models: config.models,
      systemInstruction: reviewSystemPrompt('video', hasGuide),
      parts: [
        {
          fileData: { fileUri: file.uri, mimeType: meta.mimeType },
          videoMetadata: { fps: config.fps, endOffset: `${MAX_VIDEO_SECONDS}s` },
        },
        { text: prompt },
      ],
      mediaResolution: config.resolution,
      maxOutputTokens: 6000,
      deadline,
    });

    const review = normalizeReview(data);
    if (!review) {
      console.error('[analyze-video] Unusable Gemini response', usage);
      return fail('The AI could not review this video. Please try again. (No tokens were used.)', 502);
    }

    // ─── 5. Charge + save ─────────────────────────────────────────────
    const charge = await chargeGuide(guideId, cost, 'video_review', {
      mode,
      model: modelUsed,
      fallback: modelUsed !== config.models[0].model,
      gemini_attempts: attempts,
      drive_file_id: fileId,
      duration_seconds: meta.durationSeconds,
      billed_seconds: billedSeconds,
      gemini_usage: usage,
    });
    if (!charge.success) console.error('[analyze-video] Charge failed after review:', charge.error);

    const { data: media, error: insertError } = await supabaseAdmin
      .from('media_uploads')
      .insert({
        guide_id: guideId,
        worker_session_id: sessionId,
        worker_name: workerName.trim(),
        worker_email: workerEmail.trim(),
        file_url: driveUrl.trim(),
        file_type: 'video',
        ai_score: {
          score: review.score,
          raw: { ...review, video: { mode, name: meta.name, duration_seconds: meta.durationSeconds, tokens: cost } },
        },
        ai_comment: review.comment,
        approval_status: 'pending',
      })
      .select('id')
      .single();
    if (insertError || !media) {
      console.error('[analyze-video] Insert error:', insertError);
      return fail('The review finished but could not be saved. Please try again.', 500);
    }

    return NextResponse.json({
      mediaId: media.id,
      fileName: meta.name,
      durationSeconds: meta.durationSeconds,
      tokensCharged: cost,
      score: review.score,
      feedback: review.comment,
    });
  } catch (err: any) {
    console.error('[analyze-video] Error:', err);
    if (err instanceof DriveAccessError) return fail(err.message, 400);
    if (err instanceof GeminiError && err.status === 503) {
      return fail('The AI video reviewer is very busy right now. Please try again in a few minutes. (No tokens were used.)', 503);
    }
    const timedOut = err?.name === 'TimeoutError' || /too long/i.test(err?.message || '');
    return fail(
      timedOut
        ? 'The video took too long to process. Please try a shorter or lower-resolution video. (No tokens were used.)'
        : 'Video review failed. Please try again. (No tokens were used.)',
      timedOut ? 504 : 500
    );
  } finally {
    if (geminiFileName) await deleteGeminiFile(geminiFileName);
  }
}
