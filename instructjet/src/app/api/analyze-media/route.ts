// app/api/analyze-media/route.ts
export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { createWorker } from 'tesseract.js';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { jsonrepair } from 'jsonrepair';
import { getCurrentUser } from '@/lib/session';
import { recordTeamSignal } from '@/lib/team-insights';
import { markRemindersCompleted } from '@/lib/reminders';
import { canChargeGuide, chargeGuide } from '@/lib/guide-billing';
import { geminiConfigured, generateGeminiJson, GeminiPart, normalizeReview, reviewSystemPrompt } from '@/lib/gemini';
import { IMAGE_VISION_MODELS, imageVisionCost, ImageReviewMode, normalizeImageMode } from '@/lib/review-pricing';
import path from 'path';
import os from 'os';
import fs from 'fs';

// ─── Constants ──────────────────────────────────────────────────────────────
const DEEPSEEK_API_URL = 'https://api.deepseek.com/v1/chat/completions';
const DEEPSEEK_MODEL = 'deepseek-chat';
const FETCH_TIMEOUT_MS = 120000;
const DOWNLOAD_TIMEOUT_MS = 30000;
const OCR_TIMEOUT_MS = 45000;

export const maxDuration = 300;

type OcrRunner = { recognize: (buffer: Buffer) => Promise<string>; terminate: () => Promise<void> };

// ─── Team insights + reminders ─────────────────────────────────────────────
// Consultations and finalized submissions are team activity on the guide.
// A finalized submission also stops that worker's daily reminders.
async function recordGuideActivity(opts: {
  guideId: string;
  viewerId: string | null;
  mediaIds: string[];
  kind: 'question' | 'submission';
  content: string;
  answer: string;
}) {
  try {
    const [{ data: guide }, { data: media }] = await Promise.all([
      supabaseAdmin.from('guides').select('user_id').eq('id', opts.guideId).single(),
      supabaseAdmin.from('media_uploads').select('worker_session_id, worker_email').in('id', opts.mediaIds),
    ]);
    if (opts.kind === 'submission') {
      await markRemindersCompleted(opts.guideId, (media || []).map(m => m.worker_email));
    }
    if (guide && guide.user_id === opts.viewerId) return; // owner testing their own guide
    await recordTeamSignal({
      guideId: opts.guideId,
      sessionId: media?.[0]?.worker_session_id || null,
      kind: opts.kind,
      content: opts.content,
      answerExcerpt: opts.answer,
    });
  } catch (err) {
    console.error('[analyze-media] Failed to record guide activity:', err);
  }
}

// ─── Main POST handler ─────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();

  let ocr: OcrRunner | null = null;
  try {
    const body = await req.json();
    const {
      mediaId,          // single (backward compatibility)
      mediaIds,         // array (new)
      fileUrl,          // single
      fileUrls,         // array
      imageBase64,
      fileType,
      fileTypes,
      fileName,
      fileNames,
      guideId,
      updateDB = true,
      userMessage = '',
    } = body;

    // ─── Normalize input: determine if we have multiple files ──────────
    const isMulti = Array.isArray(mediaIds) || Array.isArray(fileUrls);
    const ids = isMulti ? (mediaIds || []) : (mediaId ? [mediaId] : []);
    const urls = isMulti ? (fileUrls || []) : (fileUrl ? [fileUrl] : []);
    const types = isMulti ? (fileTypes || []) : (fileType ? [fileType] : []);
    const names = isMulti ? (fileNames || []) : (fileName ? [fileName] : []);

    console.log('[analyze-media] Received:', { isMulti, ids, urls, guideId, updateDB });

    // Workers submitting to a guide don't need an account; everything else does.
    if (!user) {
      if (!guideId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const { data: guideExists } = await supabaseAdmin.from('guides').select('id').eq('id', guideId).maybeSingle();
      if (!guideExists) {
        return NextResponse.json({ error: 'Guide not found' }, { status: 404 });
      }
    }

    // ─── If we have a single base64 (guide creation), handle separately ──
    if (imageBase64 && !isMulti) {
      // ... existing base64 handling (we keep it for backward compatibility)
      return await handleBase64(imageBase64, fileType, fileName, guideId, user, userMessage);
    }

    // ─── Validate that we have at least one file ──────────────────────
    if (ids.length === 0 && urls.length === 0) {
      return NextResponse.json({ error: 'At least one mediaId or fileUrl is required' }, { status: 400 });
    }

    // ─── If using mediaIds, fetch their file_urls from DB ─────────────
    let finalUrls = [...urls];
    let finalNames = [...names];
    let finalTypes = [...types];

    if (ids.length > 0) {
      // Fetch file_url and file_type from DB for each mediaId
      const { data: mediaRows, error: mediaError } = await supabaseAdmin
        .from('media_uploads')
        .select('id, file_url, file_type, guide_id, ai_score, ai_comment')
        .in('id', ids);

      if (mediaError) {
        console.error('[analyze-media] Error fetching media:', mediaError);
        return NextResponse.json({ error: 'Failed to fetch media records' }, { status: 500 });
      }

      if (guideId && mediaRows.some(row => row.guide_id !== guideId)) {
        return NextResponse.json({ error: 'Media does not belong to this guide' }, { status: 403 });
      }

      // Finalizing a submission that was already evaluated during preview:
      // reuse that evaluation instead of downloading + OCR-ing everything again.
      const evaluated = mediaRows.find(row => row.ai_comment && row.ai_score?.score !== undefined);
      if (updateDB && evaluated && mediaRows.length === ids.length) {
        const { error: finalizeError } = await supabaseAdmin
          .from('media_uploads')
          .update({
            ai_score: evaluated.ai_score,
            ai_comment: evaluated.ai_comment,
            approval_status: guideId ? 'pending' : null,
            updated_at: new Date().toISOString(),
          })
          .in('id', ids);
        if (finalizeError) {
          console.error('[analyze-media] Finalize error:', finalizeError);
          return NextResponse.json({ error: 'Failed to save submission' }, { status: 500 });
        }
        if (guideId) {
          await recordGuideActivity({
            guideId,
            viewerId: user?.id || null,
            mediaIds: ids,
            kind: 'submission',
            content: `Submitted ${ids.length} file(s) — score ${evaluated.ai_score.score}/100`,
            answer: evaluated.ai_comment,
          });
        }
        return NextResponse.json({
          feedback: evaluated.ai_comment,
          score: evaluated.ai_score.score,
          files_processed: ids.length,
        });
      }

      // Map the results
      const mediaMap = new Map(mediaRows.map(row => [row.id, row]));
      // Reconstruct the arrays in the same order as ids
      finalUrls = ids.map((id: string) => mediaMap.get(id)?.file_url).filter(Boolean) as string[];
      finalTypes = ids.map((id: string) => mediaMap.get(id)?.file_type || 'other');
      // If names not provided, use URL file name
      if (finalNames.length === 0) {
        finalNames = finalUrls.map((url: string) => {
          const parts = url.split('/');
          return parts[parts.length - 1] || 'file';
        });
      }
    }

    // ─── Ensure we have all arrays same length ───────────────────────
    const count = finalUrls.length;
    if (count === 0) {
      return NextResponse.json({ error: 'No valid files to analyze' }, { status: 400 });
    }

    // ─── Guide context (also decides how images are reviewed) ──────────
    let guideTitle = 'Task Guide';
    let guideContent = '';
    let hasGuide = false;
    let imageMode: ImageReviewMode = 'ocr';
    if (guideId) {
      const { data: guide, error: guideError } = await supabaseAdmin
        .from('guides')
        .select('title, content, image_review_mode')
        .eq('id', guideId)
        .single();
      if (!guideError && guide) {
        guideTitle = guide.title;
        guideContent = guide.content;
        hasGuide = true;
        imageMode = normalizeImageMode(guide.image_review_mode);
      }
    }
    const useVision = imageMode === 'vision' && geminiConfigured();

    // ─── Download and extract text from each file ─────────────────────
    // In vision mode images are kept as pixels for Gemini instead of OCR'd.
    const extractedTexts: string[] = [];
    const fileNamesForContext: string[] = [];
    const visionImages: { index: number; name: string; mimeType: string; buffer: Buffer }[] = [];

    for (let i = 0; i < count; i++) {
      const url = finalUrls[i];
      const type = finalTypes[i] || 'other';
      const name = finalNames[i] || `file_${i+1}`;

      // Uploaded video files can't be read as text; videos are reviewed
      // through /api/analyze-video (Google Drive links) instead.
      if (type === 'video' || type.startsWith('video/')) {
        extractedTexts.push('[Video file: its content could not be reviewed automatically. The reviewer should watch it.]');
        fileNamesForContext.push(name);
        continue;
      }

      try {
        console.log(`[analyze-media] Processing file ${i+1}/${count}: ${name}`);
        const accessibleUrl = await getAccessibleUrl(url);
        const response = await fetch(accessibleUrl, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
        if (!response.ok) {
          throw new Error(`Failed to fetch file: ${response.status}`);
        }
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        let text = '';
        const isImage = type === 'image' || type.startsWith('image/');
        if (isImage && useVision && buffer.length <= MAX_VISION_IMAGE_BYTES) {
          visionImages.push({ index: i, name, mimeType: imageMimeType(response.headers.get('content-type'), name), buffer });
          text = `[Image ${visionImages.length}, reviewed visually]`;
        } else if (isImage) {
          ocr ??= await createOcrRunner();
          text = await ocr.recognize(buffer);
        } else {
          const contentType = response.headers.get('content-type') || type;
          text = await extractTextFromBuffer(buffer, contentType, name);
        }

        extractedTexts.push(text || '[No text extracted]');
        fileNamesForContext.push(name);
      } catch (err: any) {
        console.error(`[analyze-media] Error processing ${name}:`, err);
        extractedTexts.push(`[Error: ${err.message || 'Failed to process file'}]`);
        fileNamesForContext.push(name);
      }
    }

    // ─── Combine extracted texts into a single context ──────────────
    let combinedText = '';
    for (let i = 0; i < extractedTexts.length; i++) {
      combinedText += `\n\n### File ${i+1}: ${fileNamesForContext[i]}\n${extractedTexts[i]}`;
    }

    // ─── AI evaluation ────────────────────────────────────────────────
    // Vision mode: Gemini looks at the images (charged to the guide). If the
    // budget is too low or Gemini fails, the images fall back to free OCR.
    let evaluation: { score: number; comment: string } | null = null;
    if (visionImages.length > 0 && guideId) {
      const cost = imageVisionCost(visionImages.length);
      const check = await canChargeGuide(guideId, cost);
      if (check.ok) {
        let visionModel = '';
        try {
          const vision = await evaluateImagesWithGemini(guideTitle, guideContent, hasGuide, visionImages, combinedText, userMessage);
          if (vision) {
            evaluation = { score: vision.score, comment: vision.comment };
            visionModel = vision.model;
          }
        } catch (err) {
          console.error('[analyze-media] Gemini vision failed, falling back to OCR:', err);
        }
        if (evaluation) {
          const charge = await chargeGuide(guideId, cost, 'image_vision_review', {
            images: visionImages.length,
            model: visionModel,
            fallback: visionModel !== IMAGE_VISION_MODELS[0].model,
            consultation: !isMulti && !updateDB,
          });
          if (!charge.success) console.error('[analyze-media] Vision charge failed:', charge.error);
        }
      } else {
        console.warn('[analyze-media] Vision skipped:', check.error);
      }

      if (!evaluation) {
        // Fallback: OCR the images we skipped, then evaluate as text.
        ocr ??= await createOcrRunner();
        for (const img of visionImages) {
          extractedTexts[img.index] = await ocr.recognize(img.buffer);
        }
        combinedText = '';
        for (let i = 0; i < extractedTexts.length; i++) {
          combinedText += `\n\n### File ${i+1}: ${fileNamesForContext[i]}\n${extractedTexts[i]}`;
        }
      }
    }

    evaluation ??= await evaluateSubmissionWithDeepSeek(
      guideTitle,
      guideContent,
      combinedText,
      userMessage,
      hasGuide,
      fileNamesForContext.length
    );

    // ─── Update all media rows with the SAME evaluation ──────────────
    // Multi-file previews store the evaluation too, so confirming can reuse it.
    if (ids.length > 0 && (updateDB || isMulti)) {
      console.log(`[analyze-media] Updating ${ids.length} media rows with evaluation`);

      const updateData: Record<string, any> = {
        ai_score: { score: evaluation.score, raw: evaluation },
        ai_comment: evaluation.comment,
        updated_at: new Date().toISOString(),
      };
      if (updateDB) updateData.approval_status = guideId ? 'pending' : null;

      const { error: updateError } = await supabaseAdmin
        .from('media_uploads')
        .update(updateData)
        .in('id', ids);

      if (updateError) {
        console.error('[analyze-media] Update error:', updateError);
      } else {
        console.log('[analyze-media] Update successful for all media');
      }
    }

    if (guideId && ids.length > 0 && (updateDB || !isMulti)) {
      await recordGuideActivity({
        guideId,
        viewerId: user?.id || null,
        mediaIds: ids,
        kind: updateDB ? 'submission' : 'question',
        content: updateDB
          ? `Submitted ${count} file(s) — score ${evaluation.score}/100`
          : `[File consultation: ${fileNamesForContext[0]}] ${userMessage}`,
        answer: evaluation.comment,
      });
    }

    return NextResponse.json({
      feedback: evaluation.comment,
      score: evaluation.score,
      files_processed: count,
      ocrText: combinedText,
    });
  } catch (error: any) {
    console.error('Analysis error:', error);
    return NextResponse.json({ error: error.message || 'Analysis failed' }, { status: 500 });
  } finally {
    if (ocr) await ocr.terminate();
  }
}

// ─── Helper: handle base64 (single file, guide creation) ──────────────────
async function handleBase64(
  imageBase64: string,
  fileType: string,
  fileName: string,
  guideId: string,
  user: any,
  userMessage: string
) {
  try {
    const base64Data = imageBase64.split(',')[1];
    if (!base64Data) {
      return NextResponse.json({ error: 'Invalid base64 data' }, { status: 400 });
    }
    const buffer = Buffer.from(base64Data, 'base64');
    const isImage = fileType?.startsWith('image/') || fileType === 'image';
    let extractedText = '';
    if (isImage) {
      const ocr = await createOcrRunner();
      try {
        extractedText = await ocr.recognize(buffer);
      } finally {
        await ocr.terminate();
      }
    } else {
      const guessedType = fileType || 'application/octet-stream';
      extractedText = await extractTextFromBuffer(buffer, guessedType, fileName || 'file');
    }

    let guideTitle = 'Task Guide';
    let guideContent = '';
    let hasGuide = false;
    if (guideId) {
      const { data: guide, error: guideError } = await supabaseAdmin
        .from('guides')
        .select('title, content')
        .eq('id', guideId)
        .single();
      if (!guideError && guide) {
        guideTitle = guide.title;
        guideContent = guide.content;
        hasGuide = true;
      }
    }

    const evaluation = await evaluateSubmissionWithDeepSeek(
      guideTitle,
      guideContent,
      extractedText,
      userMessage,
      hasGuide,
      1
    );

    return NextResponse.json({
      feedback: evaluation.comment,
      score: evaluation.score,
      ocrText: extractedText,
    });
  } catch (error: any) {
    console.error('Base64 analysis error:', error);
    return NextResponse.json({ error: error.message || 'Analysis failed' }, { status: 500 });
  }
}

// ─── Helper: get accessible URL ────────────────────────────────────────────
async function getAccessibleUrl(url: string): Promise<string> {
  if (url.includes('/storage/v1/object/public/')) return url;
  const match = url.match(/\/storage\/v1\/object\/(?:authenticated\/)?([^\/]+)\/(.+)/);
  if (match) {
    const bucket = match[1];
    const filePath = match[2];
    const { data } = await supabaseAdmin.storage.from(bucket).createSignedUrl(filePath, 60);
    if (data?.signedUrl) return data.signedUrl;
  }
  return url;
}

// ─── OCR ──────────────────────────────────────────────────────────────────
// One Tesseract worker per request, reused for every image. Every step is
// bounded by a timeout: a stuck worker must degrade to "no text" rather than
// leave the client waiting forever.
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

async function createOcrRunner(): Promise<OcrRunner> {
  const workerPath = path.resolve(
    process.cwd(),
    'node_modules/tesseract.js/src/worker-script/node/index.js'
  );
  // Use the bundled eng.traineddata when present; otherwise download it.
  // The cache must live in a writable dir (the app dir is read-only on serverless).
  const hasLocalLang = fs.existsSync(path.join(process.cwd(), 'eng.traineddata'));
  const workerPromise = createWorker('eng', 1, {
    workerPath,
    cachePath: os.tmpdir(),
    ...(hasLocalLang ? { langPath: process.cwd(), gzip: false } : {}),
  });

  let worker: Awaited<typeof workerPromise> | null = null;
  try {
    worker = await withTimeout(workerPromise, OCR_TIMEOUT_MS, 'OCR initialisation');
  } catch (err) {
    console.error('OCR init error:', err);
    workerPromise.then(w => w.terminate()).catch(() => {});
  }

  return {
    async recognize(buffer: Buffer) {
      if (!worker) return '[Image text could not be read: OCR unavailable]';
      try {
        console.log('🔍 OCR from buffer');
        const { data: { text } } = await withTimeout(worker.recognize(buffer), OCR_TIMEOUT_MS, 'OCR');
        console.log(`✅ OCR extracted ${text.length} characters`);
        return text.trim();
      } catch (err) {
        console.error('OCR error:', err);
        return '[Image text could not be read]';
      }
    },
    async terminate() {
      if (worker) await worker.terminate().catch(() => {});
    },
  };
}

// ─── Document text extraction ──────────────────────────────────────────────
async function extractTextFromBuffer(buffer: Buffer, mimeType: string, fileIdentifier: string): Promise<string> {
  let type = mimeType;

  // Infer MIME type from file extension if generic
  if (!type || type === 'application/octet-stream' || type === 'document' || type === 'other') {
    const ext = fileIdentifier.split('.').pop()?.toLowerCase();
    if (ext === 'pdf') type = 'application/pdf';
    else if (ext === 'docx') type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    else if (ext === 'doc') type = 'application/msword';
    else if (ext === 'txt') type = 'text/plain';
    else if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'gif' || ext === 'webp') type = 'image';
  }

  console.log(`[extractText] Processing ${fileIdentifier} with type: ${type}`);

  try {
    // ─── PDF ──────────────────────────────────────────────────────
    if (type === 'application/pdf') {
      try {
        // Try dynamic import with proper error handling
        const pdfParse = await import('pdf-parse');
        // pdf-parse exports a default function, but sometimes it's nested
        const parseFn = (pdfParse as any).default || pdfParse;
        if (typeof parseFn !== 'function') {
          throw new Error('pdf-parse did not return a function');
        }
        const data = await parseFn(buffer);
        const text = data?.text || '';
        return text.trim() || '[PDF was empty or had no extractable text]';
      } catch (pdfError: any) {
        console.error('[extractText] PDF parsing error:', pdfError);
        // Fallback: try to extract text using a simpler approach
        try {
          // Some PDFs can be read as text if they're not binary
          const text = buffer.toString('utf-8');
          if (text.length > 100) {
            return text.slice(0, 10000) + '\n\n[Note: Partial text extraction using fallback]';
          }
        } catch (_) {}
        return `[Error parsing PDF: ${pdfError.message || 'unknown error'}]`;
      }
    }

    // ─── DOCX ──────────────────────────────────────────────────────
    else if (type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      try {
        // Dynamic import for mammoth
        const mammoth = await import('mammoth');
        const result = await mammoth.extractRawText({ buffer });
        return result.value || '[No text found in DOCX]';
      } catch (docxError: any) {
        console.error('[extractText] DOCX parsing error:', docxError);
        return `[Error parsing DOCX: ${docxError.message || 'unknown error'}]`;
      }
    }

    // ─── DOC (older Word) ──────────────────────────────────────────
    else if (type === 'application/msword') {
      try {
        const text = buffer.toString('utf-8');
        if (text.length > 100) {
          return text.slice(0, 10000);
        }
        return '[No readable text in .doc file]';
      } catch (_) {
        return '[.doc files are not fully supported. Please upload .docx or PDF.]';
      }
    }

    // ─── Plain text ──────────────────────────────────────────────
    else if (type === 'text/plain') {
      try {
        const text = buffer.toString('utf-8');
        return text.slice(0, 10000);
      } catch (_) {
        return '[Could not read text file]';
      }
    }

    // ─── Unsupported type ────────────────────────────────────────
    else {
      // Try to read as text anyway
      try {
        const text = buffer.toString('utf-8');
        if (text.length > 100) {
          return text.slice(0, 10000);
        }
        return `[Unsupported document type: ${type || 'unknown'}]`;
      } catch (_) {
        return `[Unsupported document type: ${type || 'unknown'}]`;
      }
    }
  } catch (error: any) {
    console.error('[extractText] Unexpected error:', error);
    return `[Error extracting text: ${error.message || 'unknown'}]`;
  }
}

// ─── AI Evaluation of images using Gemini vision ───────────────────────────
const MAX_VISION_IMAGE_BYTES = 15 * 1024 * 1024;

function imageMimeType(contentType: string | null, name: string): string {
  if (contentType?.startsWith('image/')) return contentType.split(';')[0];
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'heic') return 'image/heic';
  return 'image/jpeg';
}

async function evaluateImagesWithGemini(
  title: string,
  instructions: string,
  hasGuide: boolean,
  images: { name: string; mimeType: string; buffer: Buffer }[],
  otherFilesText: string,
  userQuestion: string
): Promise<{ score: number; comment: string; model: string } | null> {
  const parts: GeminiPart[] = [];
  images.forEach((img, i) => {
    parts.push({ text: `Image ${i + 1}: ${img.name}` });
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.buffer.toString('base64') } });
  });
  let prompt = hasGuide && instructions
    ? `Task Title: ${title}\nTask Instructions:\n${instructions}\n\nThe images above are the worker's submission. Evaluate them against the instructions.`
    : 'Review the images above.';
  prompt += `\n\nAll submitted files (text extracted from non-image files):${otherFilesText}`;
  if (userQuestion) prompt += `\n\nUser's question: ${userQuestion}`;
  parts.push({ text: prompt });

  // Bounded so a busy Gemini still leaves time for the free OCR fallback.
  const { data, usage, model, attempts } = await generateGeminiJson({
    models: IMAGE_VISION_MODELS,
    systemInstruction: reviewSystemPrompt('images', hasGuide),
    parts,
    mediaResolution: 'MEDIA_RESOLUTION_HIGH',
    maxOutputTokens: 5000,
    timeoutMs: 90_000,
    deadline: Date.now() + 150_000,
  });
  console.log('[analyze-media] Gemini vision:', { model, attempts, usage });
  const review = normalizeReview(data);
  return review ? { ...review, model } : null;
}

// ─── AI Evaluation using DeepSeek ──────────────────────────────────────────
async function evaluateSubmissionWithDeepSeek(
  title: string,
  instructions: string,
  extractedText: string,
  userQuestion: string,
  hasGuide: boolean,
  fileCount: number
): Promise<{ score: number; comment: string }> {
  let systemPrompt = `You are an AI that analyzes images and documents.`;
  let userMessage = `Extracted text from ${fileCount} file(s):\n${extractedText || '[No text extracted]'}`;

  if (hasGuide && instructions) {
    systemPrompt = `You are an AI that **evaluates** how well a worker followed a set of task instructions.
You will receive text extracted from one or more files submitted by the worker.
Your evaluation must be structured and include the following sections:
1. ✅ **What was done correctly** – highlight what the worker did right.
2. ❌ **Mistakes and errors** – point out specific errors, omissions, or incorrect steps.
3. 💡 **Possible improvements** – suggest concrete ways to improve the submission.
4. 📝 **Misunderstandings** – identify any misinterpretations of the instructions.
5. 🎯 **Overall score** – a numeric score from 0 to 100 based on accuracy, completeness, and adherence to the instructions.

Be **constructive and specific**. Use bullet points where appropriate. Do not be overly harsh, but do not sugarcoat. Provide actionable feedback that helps the worker improve.

Output ONLY valid JSON with the following structure:
{
  "score": <integer 0-100>,
  "comment": "<your detailed evaluation with all sections>"
}`;

    userMessage = `Task Title: ${title}\nTask Instructions:\n${instructions}\n\nWorker Submission Text (${fileCount} file(s)):\n${extractedText || '[No text extracted]'}`;
  } else {
    systemPrompt = `You are an AI that analyzes images or documents and provides **helpful, constructive feedback**.
Consider the extracted text and the user's question if provided.
Provide a clear, concise analysis and, if possible, a qualitative score (0-100) indicating relevance or clarity.
If it's a general document, highlight strengths, weaknesses, and suggestions for improvement.

Output ONLY valid JSON: {"score": integer 0-100, "comment": "string"}`;

    userMessage = `Analyze the following extracted text from ${fileCount} file(s):\n${extractedText || '[No text extracted]'}`;
  }

  if (userQuestion) {
    userMessage += `\n\nUser's question: ${userQuestion}`;
  }

  const deepseekMessages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userMessage }
  ];

  console.log('🚀 Calling DeepSeek for evaluation (multiple files)...');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(DEEPSEEK_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.DEEPSEEK_KEY}`,
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL,
        messages: deepseekMessages,
        temperature: 0.3,
        max_tokens: 800,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('DeepSeek API error:', response.status, errorText);
      throw new Error(`DeepSeek API error: ${response.status}`);
    }

    const data = await response.json();
    let aiResponse = data.choices[0]?.message?.content || '';

    console.log('🤖 Raw DeepSeek response length:', aiResponse.length);

    // Extract JSON from response
    let cleanResponse = aiResponse.trim();
    const codeBlockMatch = cleanResponse.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (codeBlockMatch) {
      cleanResponse = codeBlockMatch[1].trim();
    }

    let parsed = null;
    try {
      parsed = JSON.parse(cleanResponse);
    } catch (e) {
      try {
        const repaired = jsonrepair(cleanResponse);
        parsed = JSON.parse(repaired);
      } catch (e2) {
        const jsonMatch = cleanResponse.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            const repairedMatch = jsonrepair(jsonMatch[0]);
            parsed = JSON.parse(repairedMatch);
          } catch (e3) {}
        }
      }
    }

    if (parsed && typeof parsed.score === 'number' && typeof parsed.comment === 'string') {
      const score = Math.min(100, Math.max(0, parsed.score));
      const comment = parsed.comment;
      return { score, comment };
    }

    console.warn('No valid JSON found in DeepSeek response');
    return { score: 50, comment: 'The AI could not evaluate your submission properly. Please try again.' };
  } catch (error: any) {
    clearTimeout(timeoutId);
    console.error('DeepSeek evaluation error:', error);
    return { score: 0, comment: 'Evaluation failed due to AI service error. Please try again later.' };
  }
}