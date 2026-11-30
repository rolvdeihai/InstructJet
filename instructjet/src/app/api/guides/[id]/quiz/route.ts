// app/api/guides/[id]/quiz/route.ts
//
// GET   – anyone: the published understanding check (without grading hints).
//         Owner: the full quiz incl. drafts (null until generated).
// POST  – owner: { action: 'generate' } → AI draft if none exists yet;
//         { action: 'regenerate' } → replace with a new AI draft (unpublishes).
//         Each AI draft costs the owner QUIZ_GENERATE_COST tokens.
// PUT   – owner: { questions?, status? } → save edits / publish / unpublish.
//         Creates the quiz when none exists yet (questions drafted while
//         creating the guide are saved this way right after it is published).

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getUserFromSession } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getOwnedGuide } from '@/lib/guide-owner';
import { createDraftQuiz, publicQuestions, sanitizeQuestions, QUIZ_GENERATE_COST } from '@/lib/quiz';
import { checkSufficientTokens, deductTokens } from '@/lib/token-manager';

export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { data: guide } = await supabaseAdmin
    .from('guides')
    .select('id, user_id, title, content, team_profile')
    .eq('id', id)
    .single();
  if (!guide) return NextResponse.json({ error: 'Guide not found' }, { status: 404 });

  const cookieStore = await cookies();
  const user = await getUserFromSession(cookieStore.get('instructjet_session')?.value);
  const isOwner = !!user && user.id === guide.user_id;

  if (!isOwner) {
    const { data: quiz } = await supabaseAdmin
      .from('guide_quizzes')
      .select('status, questions')
      .eq('guide_id', id)
      .eq('status', 'published')
      .maybeSingle();
    return NextResponse.json({
      isOwner: false,
      quiz: quiz ? { status: 'published', questions: publicQuestions(quiz.questions || []) } : null,
    });
  }

  const { data: quiz } = await supabaseAdmin.from('guide_quizzes').select('*').eq('guide_id', id).maybeSingle();
  const { count: responses } = await supabaseAdmin
    .from('guide_quiz_responses')
    .select('id', { count: 'exact', head: true })
    .eq('guide_id', id);

  return NextResponse.json({ isOwner: true, quiz: quiz || null, responses: responses || 0 });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const owned = await getOwnedGuide(id);
  if (owned.error) return owned.error;
  const body = await req.json().catch(() => ({}));
  if (body?.action !== 'generate' && body?.action !== 'regenerate') {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }
  const force = body.action === 'regenerate';
  if (!force) {
    const { data: existing } = await supabaseAdmin.from('guide_quizzes').select('*').eq('guide_id', id).maybeSingle();
    if (existing) return NextResponse.json({ quiz: existing });
  }
  if (!(await checkSufficientTokens(owned.user.id, QUIZ_GENERATE_COST))) {
    return NextResponse.json(
      { error: `Not enough tokens to draft questions (needs ${QUIZ_GENERATE_COST.toLocaleString()}).` },
      { status: 402 }
    );
  }
  try {
    const quiz = await createDraftQuiz(owned.guide, { force: true });
    await deductTokens(owned.user.id, QUIZ_GENERATE_COST, 'quiz_generate', { guide_id: id });
    return NextResponse.json({ quiz });
  } catch (err: any) {
    console.error('Quiz generation failed:', err);
    return NextResponse.json({ error: 'Could not generate questions. Try again in a moment. (No tokens were deducted.)' }, { status: 502 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const owned = await getOwnedGuide(id, 'id, user_id');
  if (owned.error) return owned.error;
  const body = await req.json().catch(() => ({}));

  const { data: current } = await supabaseAdmin.from('guide_quizzes').select('*').eq('guide_id', id).maybeSingle();
  if (!current) {
    // First save (from the guide creator): create the quiz with these questions.
    const questions = sanitizeQuestions(body?.questions);
    if (!questions.length) return NextResponse.json({ error: 'Add at least one question' }, { status: 400 });
    const now = new Date().toISOString();
    const published = body?.status === 'published';
    const { data, error } = await supabaseAdmin
      .from('guide_quizzes')
      .insert({ guide_id: id, status: published ? 'published' : 'draft', questions, generated_at: now, published_at: published ? now : null, updated_at: now })
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ quiz: data });
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const questions = body?.questions !== undefined ? sanitizeQuestions(body.questions) : (current.questions as any[]);
  if (body?.questions !== undefined) update.questions = questions;

  if (body?.status === 'published' || body?.status === 'draft') {
    if (body.status === 'published' && !questions.length) {
      return NextResponse.json({ error: 'Add at least one question before publishing' }, { status: 400 });
    }
    update.status = body.status;
    update.published_at = body.status === 'published' ? new Date().toISOString() : null;
  }

  const { data, error } = await supabaseAdmin
    .from('guide_quizzes')
    .update(update)
    .eq('guide_id', id)
    .select('*')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ quiz: data });
}
