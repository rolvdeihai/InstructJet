// src/lib/quiz.ts
//
// "Understanding check" on a shared guide: a few Feynman-style questions where
// a team member explains a concept from the SOP in their own words. The AI
// drafts the questions, the guide owner reviews and publishes them, and the AI
// grades each explanation. Results show the owner which parts of the SOP are
// misunderstood (i.e. badly communicated), and feed the team insights analysis.

import { supabaseAdmin } from '@/lib/supabase-admin';
import { callDeepSeekJson, recordTeamSignal } from '@/lib/team-insights';
import { teamProfileToPrompt, TeamProfile } from '@/lib/team-profile';

export const MAX_QUESTIONS = 6;
export const MAX_ANSWER_LENGTH = 2000;
/** Attempts a single browser session may submit per guide (grading costs an AI call). */
export const MAX_ATTEMPTS_PER_SESSION = 3;
/** Tokens charged to the guide publisher for drafting the questions. */
export const QUIZ_GENERATE_COST = 2000;
/** Tokens charged to the guide publisher each time a team member's answers are checked. */
export const QUIZ_GRADE_COST = 1000;

export interface QuizQuestion {
  id: string;
  concept: string;
  section: string | null;
  question: string;
  /** Key ideas a good explanation covers. Owner-only; used for grading. */
  expected_points: string[];
}

export type Verdict = 'understood' | 'partial' | 'misunderstood';

export interface GradedAnswer {
  question_id: string;
  question: string;
  concept: string;
  answer: string;
  score: number;
  verdict: Verdict;
  feedback: string;
  misconception: string | null;
}

export interface QuizRow {
  guide_id: string;
  status: 'draft' | 'published';
  questions: QuizQuestion[];
  generated_at: string;
  published_at: string | null;
  updated_at: string;
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const newId = () => Math.random().toString(36).slice(2, 10);

/** Validates questions coming from the AI or the owner's editor. */
export function sanitizeQuestions(input: unknown): QuizQuestion[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((q: any) => ({
      id: text(q?.id, 20) || newId(),
      concept: text(q?.concept, 80),
      section: text(q?.section, 120) || null,
      question: text(q?.question, 600),
      expected_points: (Array.isArray(q?.expected_points) ? q.expected_points : [])
        .map((p: unknown) => text(p, 300))
        .filter(Boolean)
        .slice(0, 6),
    }))
    .filter(q => q.question)
    .map(q => ({ ...q, concept: q.concept || q.question.slice(0, 60) }))
    .slice(0, MAX_QUESTIONS);
}

/** Strips grading hints before questions are sent to team members. */
export function publicQuestions(questions: QuizQuestion[]) {
  return questions.map(({ id, concept, question }) => ({ id, concept, question }));
}

// ─── Generation ──────────────────────────────────────────────────────────────
const GENERATE_SYSTEM_PROMPT = `You write short "understanding checks" for SOPs (standard operating procedures) using the Feynman technique.
A team member who just read the SOP answers each question by explaining an idea in their own words, simply, as if teaching a new colleague. A good answer proves they understand WHY and HOW, not that they can copy a sentence.

Rules:
- 3 to 5 questions. Each targets ONE concept that matters for doing the work correctly: the purpose of a step, the reason behind a rule, a decision point, a common pitfall, how steps connect.
- Prefer "Explain in your own words…", "Why do we…", "What would go wrong if…", "How would you explain to a new teammate…", or a short realistic scenario ("A customer asks X — what do you do and why?").
- No trivia, no yes/no questions, no multiple choice, no questions that can be answered by copying one line of the SOP.
- Answerable in 2-5 sentences using only the SOP.
- Write the questions in the same language as the SOP.
- "expected_points": 2-4 key ideas a correct explanation must contain, taken from the SOP. These are for grading and are hidden from the team.
- "section": the SOP heading the concept comes from, or null.

Return ONLY a JSON object:
{ "questions": [ { "concept": "<2-6 word concept name>", "section": "<heading or null>", "question": "<question>", "expected_points": ["<point>", "..."] } ] }`;

export async function generateQuizQuestions(guide: {
  title: string;
  content: string;
  team_profile: TeamProfile | null;
}): Promise<QuizQuestion[]> {
  const profile = teamProfileToPrompt(guide.team_profile);
  const result = await callDeepSeekJson(
    GENERATE_SYSTEM_PROMPT,
    `SOP title: ${guide.title}

<<<SOP
${guide.content.slice(0, 24_000)}
SOP>>>

${profile ? `${profile}\nPitch the wording at this team's level.` : ''}`,
    2000
  );
  const questions = sanitizeQuestions(result?.questions);
  if (!questions.length) throw new Error('The AI did not return any questions');
  return questions;
}

/** Creates (or replaces) the guide's draft quiz. Never touches a published quiz unless `force`. */
export async function createDraftQuiz(
  guide: { id: string; title: string; content: string; team_profile: TeamProfile | null },
  { force = false } = {}
): Promise<QuizRow | null> {
  if (!force) {
    const { data: existing } = await supabaseAdmin.from('guide_quizzes').select('*').eq('guide_id', guide.id).maybeSingle();
    if (existing) return existing as QuizRow;
  }
  const questions = await generateQuizQuestions(guide);
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from('guide_quizzes')
    .upsert({ guide_id: guide.id, status: 'draft', questions, generated_at: now, published_at: null, updated_at: now })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as QuizRow;
}

// ─── Grading ─────────────────────────────────────────────────────────────────
const GRADE_SYSTEM_PROMPT = `You check a team member's understanding of an SOP. For each question they explained a concept in their own words (Feynman technique).
Grade the UNDERSTANDING, not grammar, spelling, length or style. Accept any wording, language or example that shows the right idea. Use the SOP and the expected points as the reference; do not require details the SOP does not contain.

For each answer:
- "score": 0-100.
- "verdict": "understood" (covers the key ideas correctly, score ≥ 75), "partial" (right direction but misses or blurs a key idea, 40-74), "misunderstood" (wrong, contradicts the SOP, empty or off-topic, < 40).
- "feedback": 1-2 friendly sentences addressed to the member ("you"): what they got right and what to revisit. Do not paste the full answer.
- "misconception": if not "understood", ONE short sentence naming the specific wrong or missing idea (written for the SOP owner, e.g. "Thinks refunds need manager approval at any amount"). Otherwise null.

Write feedback in the same language as the member's answer.
Return ONLY a JSON object:
{ "results": [ { "question_id": "<id>", "score": <n>, "verdict": "...", "feedback": "...", "misconception": "<...>" | null } ] }`;

export async function gradeAnswers(
  guide: { title: string; content: string },
  questions: QuizQuestion[],
  answers: Record<string, string>
): Promise<GradedAnswer[]> {
  const items = questions.map((q, i) => `${i + 1}. question_id=${q.id}
   Concept: ${q.concept}
   Question: ${q.question}
   Expected points: ${q.expected_points.join(' | ') || '(use the SOP)'}
   Member's answer: ${(answers[q.id] || '').trim() || '(no answer)'}`);

  const result = await callDeepSeekJson(
    GRADE_SYSTEM_PROMPT,
    `SOP title: ${guide.title}

<<<SOP
${guide.content.slice(0, 20_000)}
SOP>>>

Answers to grade:
${items.join('\n\n')}`,
    2000
  );
  const results: any[] = Array.isArray(result?.results) ? result.results : [];

  return questions.map(q => {
    const answer = (answers[q.id] || '').trim().slice(0, MAX_ANSWER_LENGTH);
    const r = results.find(x => x?.question_id === q.id) || {};
    let score = typeof r.score === 'number' && isFinite(r.score) ? Math.max(0, Math.min(100, Math.round(r.score))) : 0;
    if (!answer) score = 0;
    const verdict: Verdict = ['understood', 'partial', 'misunderstood'].includes(r.verdict)
      ? r.verdict
      : score >= 75 ? 'understood' : score >= 40 ? 'partial' : 'misunderstood';
    return {
      question_id: q.id,
      question: q.question,
      concept: q.concept,
      answer,
      score,
      verdict: answer ? verdict : 'misunderstood',
      feedback: text(r.feedback, 600) || (answer ? '' : 'No answer was given.'),
      misconception: verdict === 'understood' ? null : text(r.misconception, 300) || null,
    };
  });
}

/** Logs each graded answer as a team signal so the insights analysis sees it. */
export async function recordQuizSignals(guideId: string, sessionId: string | null, graded: GradedAnswer[]) {
  for (const g of graded) {
    await recordTeamSignal({
      guideId,
      sessionId,
      kind: 'quiz',
      content: `Understanding check — ${g.concept}. Q: ${g.question} | Member's explanation: ${g.answer || '(no answer)'}`,
      answerExcerpt: `Verdict: ${g.verdict} (${g.score}/100).${g.misconception ? ` Misconception: ${g.misconception}` : ''}`,
    });
  }
}

// ─── Owner analytics ─────────────────────────────────────────────────────────
export interface QuestionStats {
  question_id: string;
  concept: string;
  question: string;
  responses: number;
  avg_score: number;
  understood: number;
  partial: number;
  misunderstood: number;
  misconceptions: { member: string; text: string }[];
}

export function summarizeResponses(
  questions: QuizQuestion[],
  responses: { worker_name: string; answers: GradedAnswer[] }[]
): QuestionStats[] {
  return questions
    .map(q => {
      const graded = responses.flatMap(r =>
        (r.answers || []).filter(a => a.question_id === q.id).map(a => ({ ...a, member: r.worker_name }))
      );
      return {
        question_id: q.id,
        concept: q.concept,
        question: q.question,
        responses: graded.length,
        avg_score: graded.length ? Math.round(graded.reduce((s, a) => s + a.score, 0) / graded.length) : 0,
        understood: graded.filter(a => a.verdict === 'understood').length,
        partial: graded.filter(a => a.verdict === 'partial').length,
        misunderstood: graded.filter(a => a.verdict === 'misunderstood').length,
        misconceptions: graded
          .filter(a => a.misconception)
          .map(a => ({ member: a.member, text: a.misconception as string }))
          .slice(0, 20),
      };
    })
    // Most misunderstood first.
    .sort((a, b) => (a.responses ? a.avg_score : 101) - (b.responses ? b.avg_score : 101));
}
