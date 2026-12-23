// src/lib/guide-billing.ts
//
// Charges AI work done for a guide's workers (consultations, video and image
// reviews) to the guide creator: it must fit both the guide's budget cap and
// the creator's token balance. Same rules as /api/worker-chat.

import { supabaseAdmin } from '@/lib/supabase-admin';
import { checkSufficientTokens, deductTokens } from '@/lib/token-manager';

export type GuideChargeCheck =
  | { ok: true; creatorUserId: string; budgetRemaining: number }
  | { ok: false; error: string };

export async function canChargeGuide(guideId: string, tokens: number): Promise<GuideChargeCheck> {
  const { data: guide } = await supabaseAdmin
    .from('guides')
    .select('user_id, token_budget_remaining')
    .eq('id', guideId)
    .single();
  if (!guide) return { ok: false, error: 'Guide not found' };
  const budgetRemaining = guide.token_budget_remaining || 0;
  if (budgetRemaining < tokens) {
    return {
      ok: false,
      error: `This guide's budget is too low for this review (needs ${tokens.toLocaleString()} tokens, ${budgetRemaining.toLocaleString()} left). Ask the guide creator to increase the budget.`,
    };
  }
  if (!(await checkSufficientTokens(guide.user_id, tokens))) {
    return { ok: false, error: 'The guide creator does not have enough tokens for this review.' };
  }
  return { ok: true, creatorUserId: guide.user_id, budgetRemaining };
}

export async function chargeGuide(
  guideId: string,
  tokens: number,
  feature: string,
  metadata: Record<string, unknown>
): Promise<{ success: boolean; error?: string }> {
  const check = await canChargeGuide(guideId, tokens);
  if (!check.ok) return { success: false, error: check.error };

  const deduction = await deductTokens(check.creatorUserId, tokens, feature, { guide_id: guideId, ...metadata });
  if (!deduction.success) return { success: false, error: deduction.error };

  const { error } = await supabaseAdmin
    .from('guides')
    .update({
      token_budget_remaining: check.budgetRemaining - tokens,
      updated_at: new Date().toISOString(),
    })
    .eq('id', guideId);
  if (error) console.error('[guide-billing] Failed to update guide budget:', error);
  return { success: true };
}
