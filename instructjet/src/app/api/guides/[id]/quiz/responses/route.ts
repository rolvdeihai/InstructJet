// app/api/guides/[id]/quiz/responses/route.ts
//
// POST – a team member submits answers to the published understanding check;
//        the AI grades each explanation and the result is returned to them.
//        Each check costs the guide publisher QUIZ_GRADE_COST tokens, taken from
//        their balance and (for team members) the guide's worker budget, like
//        worker chat.
// GET  – owner: every response plus a per-question breakdown, most
//        misunderstood concept first.

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getUserFromSession } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getOwnedGuide } from '@/lib/guide-owner';
import { checkSufficientTokens, deductTokens } from '@/lib/token-manager';
import {
  gradeAnswers,
  recordQuizSignals,
  summarizeResponses,
  MAX_ANSWER_LENGTH,
  MAX_ATTEMPTS_PER_SESSION,
  QUIZ_GRADE_COST,
  QuizQuestion,
  GradedAnswer,
} from '@/lib/quiz';

export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '';
  const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.slice(0, 64) : null;
  const rawAnswers = body?.answers && typeof body.answers === 'object' ? body.answers : {};
  if (!name) return NextResponse.json({ error: 'Please enter your name' }, { status: 400 });

  const [{ data: guide }, { data: quiz }] = await Promise.all([
    supabaseAdmin.from('guides').select('id, user_id, title, content, token_budget_remaining').eq('id', id).single(),
    supabaseAdmin.from('guide_quizzes').select('status, questions').eq('guide_id', id).maybeSingle(),
  ]);
  if (!guide) return NextResponse.json({ error: 'Guide not found' }, { status: 404 });
  if (!quiz || quiz.status !== 'published') {
    return NextResponse.json({ error: 'This understanding check is not open' }, { status: 404 });
  }
  const questions = (quiz.questions || []) as QuizQuestion[];

  const answers: Record<string, string> = {};
  for (const q of questions) {
    const a = rawAnswers[q.id];
    if (typeof a === 'string') answers[q.id] = a.slice(0, MAX_ANSWER_LENGTH);
  }
  if (!Object.values(answers).some(a => a.trim())) {
    return NextResponse.json({ error: 'Answer at least one question' }, { status: 400 });
  }

  // Grading costs an AI call; cap retakes per browser session.
  if (sessionId) {
    const { count } = await supabaseAdmin
      .from('guide_quiz_responses')
      .select('id', { count: 'exact', head: true })
      .eq('guide_id', id)
      .eq('session_id', sessionId);
    if ((count || 0) >= MAX_ATTEMPTS_PER_SESSION) {
      return NextResponse.json({ error: `You've reached the limit of ${MAX_ATTEMPTS_PER_SESSION} attempts.` }, { status: 429 });
    }
  }

  const cookieStore = await cookies();
  const viewer = await getUserFromSession(cookieStore.get('instructjet_session')?.value);
  const isOwner = viewer?.id === guide.user_id;

  // The publisher pays for the AI check.
  const budgetRemaining = guide.token_budget_remaining || 0;
  if (!isOwner && budgetRemaining < QUIZ_GRADE_COST) {
    return NextResponse.json(
      { error: 'This guide has run out of AI budget. Ask the guide owner to top it up.' },
      { status: 402 }
    );
  }
  if (!(await checkSufficientTokens(guide.user_id, QUIZ_GRADE_COST))) {
    return NextResponse.json(
      { error: isOwner ? 'You do not have enough tokens to run the AI check.' : 'The guide owner has run out of tokens. Ask them to top up.' },
      { status: 402 }
    );
  }

  let graded: GradedAnswer[];
  try {
    graded = await gradeAnswers(guide, questions, answers);
  } catch (err) {
    console.error('Quiz grading failed:', err);
    return NextResponse.json({ error: 'Could not check your answers right now. Please try again.' }, { status: 502 });
  }
  const overall = graded.length ? Math.round(graded.reduce((s, g) => s + g.score, 0) / graded.length) : 0;

  await deductTokens(guide.user_id, QUIZ_GRADE_COST, 'quiz_grade', { guide_id: id, preview: isOwner });
  if (!isOwner) {
    const { error: budgetError } = await supabaseAdmin
      .from('guides')
      .update({ token_budget_remaining: Math.max(0, budgetRemaining - QUIZ_GRADE_COST), updated_at: new Date().toISOString() })
      .eq('id', id);
    if (budgetError) console.error('Failed to update guide budget after quiz grading:', budgetError);
  }

  // The owner can try their own quiz without polluting the team's results.
  if (!isOwner) {
    const { error } = await supabaseAdmin.from('guide_quiz_responses').insert({
      guide_id: id,
      session_id: sessionId,
      worker_name: name,
      worker_email: email || null,
      answers: graded,
      overall_score: overall,
    });
    if (error) console.error('Failed to save quiz response:', error);
    await recordQuizSignals(id, sessionId, graded);
  }

  return NextResponse.json({ results: graded, overall_score: overall, preview: isOwner });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const owned = await getOwnedGuide(id, 'id, user_id');
  if (owned.error) return owned.error;

  const [{ data: quiz }, { data: responses }] = await Promise.all([
    supabaseAdmin.from('guide_quizzes').select('status, questions, published_at').eq('guide_id', id).maybeSingle(),
    supabaseAdmin
      .from('guide_quiz_responses')
      .select('id, worker_name, worker_email, answers, overall_score, created_at')
      .eq('guide_id', id)
      .order('created_at', { ascending: false })
      .limit(300),
  ]);

  const rows = (responses || []) as { worker_name: string; answers: GradedAnswer[]; overall_score: number }[];
  const questions = (quiz?.questions || []) as QuizQuestion[];
  return NextResponse.json({
    quiz: quiz || null,
    responses: rows,
    questions: summarizeResponses(questions, rows),
    overall_score: rows.length ? Math.round(rows.reduce((s, r) => s + r.overall_score, 0) / rows.length) : null,
    members: new Set(rows.map(r => r.worker_name.toLowerCase())).size,
  });
}
