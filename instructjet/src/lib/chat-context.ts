// src/lib/chat-context.ts
//
// Context pricing for the guide creation/editing chat. Every message sends
// the current guide plus recent conversation to the AI, so long guides and
// long chats cost more. A message is 1,000 tokens while the context stays
// within the included allowance; past it, each extra block of context must be
// unlocked and adds 1,000 tokens per message. Measured on what is actually
// sent, so publishing and re-editing a long guide does not reset it, while
// starting a fresh conversation (the guide is kept) does shrink it.

export const BASE_MESSAGE_COST = 1000;
export const CONTEXT_INCLUDED_TOKENS = 16_000;
export const CONTEXT_BLOCK_TOKENS = 16_000;
export const CONTEXT_BLOCK_COST = 1000;
export const CONTEXT_MAX_TOKENS = 96_000; // keeps room under the model's 128k window
/** Long guides/revisions that need a continuation call (>8k output tokens). */
export const CONTINUATION_COST = 1000;

/** Rough LLM token estimate (≈4 characters per token for English/Indonesian). */
export function estimateTokens(text: string | null | undefined): number {
  return text ? Math.ceil(text.length / 4) : 0;
}

/** Extra context blocks needed beyond the included allowance. */
export function contextBlocksNeeded(contextTokens: number): number {
  if (contextTokens <= CONTEXT_INCLUDED_TOKENS) return 0;
  return Math.ceil((contextTokens - CONTEXT_INCLUDED_TOKENS) / CONTEXT_BLOCK_TOKENS);
}

export function messageCostForContext(contextTokens: number): number {
  return BASE_MESSAGE_COST + contextBlocksNeeded(contextTokens) * CONTEXT_BLOCK_COST;
}

/** The context size the given number of unlocked blocks allows. */
export function contextAllowance(unlockedBlocks: number): number {
  return Math.min(CONTEXT_MAX_TOKENS, CONTEXT_INCLUDED_TOKENS + Math.max(0, unlockedBlocks) * CONTEXT_BLOCK_TOKENS);
}
