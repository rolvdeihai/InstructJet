// app/api/guides/[id]/quiz/route.ts
//
// GET   – anyone: the published understanding check (without grading hints).
//         Owner: the full quiz incl. drafts (null until generated).
// POST  – owner: { action: 'generate' } → AI draft if none exists yet;
//         { action: 'regenerate' } → replace with a new AI draft (unpublishes).
// PUT   – owner: { questions?, status? } → save edits / publish / unpublish.

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getUserFromSession } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getOwnedGuide } from '@/lib/guide-owner';
import { createDraftQuiz, publicQuestions, sanitizeQuestions } from '@/lib/quiz';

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
  try {
    const quiz = await createDraftQuiz(owned.guide, { force: body.action === 'regenerate' });
    return NextResponse.json({ quiz });
  } catch (err: any) {
    console.error('Quiz regeneration failed:', err);
    return NextResponse.json({ error: 'Could not generate questions. Try again in a moment.' }, { status: 502 });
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
  if (!current) return NextResponse.json({ error: 'No quiz to update' }, { status: 404 });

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
