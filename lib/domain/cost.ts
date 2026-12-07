/** USD per million tokens. Unknown models fall back to DEFAULT, so the estimate is never silently zero. */
const PRICES: Record<string, { input: number; cachedInput: number; output: number }> = {
  "gpt-5": { input: 1.25, cachedInput: 0.125, output: 10 },
  "gpt-5-mini": { input: 0.25, cachedInput: 0.025, output: 2 },
  "gpt-5-nano": { input: 0.05, cachedInput: 0.005, output: 0.4 },
  "gpt-4.1": { input: 2, cachedInput: 0.5, output: 8 },
  "gpt-4.1-mini": { input: 0.4, cachedInput: 0.1, output: 1.6 },
  "gpt-4o": { input: 2.5, cachedInput: 1.25, output: 10 },
  "gpt-4o-mini": { input: 0.15, cachedInput: 0.075, output: 0.6 },
};
const DEFAULT = PRICES["gpt-5-mini"]!;
/** USD per web search tool call. */
export const WEB_SEARCH_CALL_USD = 0.01;

export interface AiUsage {
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  webSearchCalls: number;
}

function priceFor(model: string) {
  if (PRICES[model]) return PRICES[model]!;
  // Dated snapshots such as "gpt-5-mini-2025-08-07" share the base model's price.
  const base = Object.keys(PRICES)
    .sort((a, b) => b.length - a.length)
    .find((k) => model.startsWith(k));
  return base ? PRICES[base]! : DEFAULT;
}

export function estimateCostUsd(usage: AiUsage[]): number {
  let total = 0;
  for (const u of usage) {
    const p = priceFor(u.model);
    const uncached = Math.max(0, u.inputTokens - u.cachedInputTokens);
    total += (uncached * p.input + u.cachedInputTokens * p.cachedInput + u.outputTokens * p.output) / 1_000_000;
    total += u.webSearchCalls * WEB_SEARCH_CALL_USD;
  }
  return Math.round(total * 10_000) / 10_000;
}
