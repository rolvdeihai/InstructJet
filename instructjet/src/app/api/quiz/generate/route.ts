// app/api/quiz/generate/route.ts
//
// POST – signed-in user: drafts understanding-check questions for a guide that
//        is still being created (not saved yet). Body: { title, content, teamProfile }.
//        Charges QUIZ_GENERATE_COST tokens to the user (the future publisher).
//        The questions are saved together with the guide when it is published.

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getUserFromSession } from '@/lib/auth';
import { checkSufficientTokens, deductTokens } from '@/lib/token-manager';
import { generateQuizQuestions, QUIZ_GENERATE_COST } from '@/lib/quiz';
import { sanitizeTeamProfile } from '@/lib/team-profile';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const user = await getUserFromSession(cookieStore.get('instructjet_session')?.value);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => null);
  const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 300) : '';
  const content = typeof body?.content === 'string' ? body.content : '';
  if (content.trim().length < 50) {
    return NextResponse.json({ error: 'Write the guide first' }, { status: 400 });
  }

  if (!(await checkSufficientTokens(user.id, QUIZ_GENERATE_COST))) {
    return NextResponse.json(
      { error: `Not enough tokens to draft the understanding check (needs ${QUIZ_GENERATE_COST.toLocaleString()}).` },
      { status: 402 }
    );
  }

  try {
    const questions = await generateQuizQuestions({
      title: title || 'Untitled guide',
      content,
      team_profile: sanitizeTeamProfile(body?.teamProfile),
    });
    await deductTokens(user.id, QUIZ_GENERATE_COST, 'quiz_generate', { title, question_count: questions.length });
    return NextResponse.json({ questions, cost: QUIZ_GENERATE_COST });
  } catch (err) {
    console.error('Quiz generation failed:', err);
    return NextResponse.json({ error: 'Could not generate questions. Try again in a moment. (No tokens were deducted.)' }, { status: 502 });
  }
}
