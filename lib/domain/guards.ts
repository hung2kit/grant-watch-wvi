import { hasValue, isRollingText, normaliseDeadline } from "./deadline";
import type { ExtractedOpportunity } from "./opportunity";

/** Score ceiling for an item whose own explanation says it does not fit. Below every feature threshold in use. */
export const CONTRADICTION_CAP = 30;

/**
 * Phrases in fit_reason that mean the opportunity is closed to us even when the number says otherwise.
 * Kept specific on purpose: "restricted to NGOs" is fine for an NGO, "restricted to US-based" is not.
 */
const CONTRADICTIONS: RegExp[] = [
  /\bineligible\b/i,
  /\bnot eligible\b/i,
  /\b(restricted|limited|only open|only available|open only|available only)\s+to\s+(organi[sz]ations?|entities|applicants|institutions|ngos|nonprofits|charities|residents|citizens|businesses|companies|universities)?\s*(based|registered|located|headquartered|incorporated)\s+in\b/i,
  /\b(restricted|limited)\s+to\s+(u\.?s\.?|uk|eu|domestic|national|local)\b/i,
  /\b(u\.?s\.?|uk|eu|domestic)[- ](based|registered)\s+(organi[sz]ations?|entities|applicants)\s+only\b/i,
  /\b(outside|not in|not within|beyond)\s+(the\s+|our\s+)?(target\s+|eligible\s+|focus\s+)?(region|geograph\w*|countr(y|ies)|scope)\b/i,
  /\b(our|the organi[sz]ation'?s?)\s+(countr(y|ies)|region)\s+(is|are)\s+not\s+(listed|included|eligible|covered)\b/i,
  /\bnot\s+(listed|included|covered)\s+(among|in)\s+(the\s+)?(eligible|target)\b/i,
  /\b(does not|doesn't|do not)\s+(cover|include|list)\s+(our|the organi[sz]ation'?s?)\b/i,
];

export function contradictsItself(fitReason: string | null | undefined): boolean {
  return !!fitReason && CONTRADICTIONS.some((re) => re.test(fitReason));
}

export interface GuardedOpportunity {
  item: ExtractedOpportunity;
  deadlineNorm: string | null;
  rolling: boolean;
  expired: boolean;
  /** Which guards changed the item, for logs and tests. */
  applied: ("expired" | "contradiction")[];
}

export type GuardResult = { keep: true; value: GuardedOpportunity } | { keep: false; reason: "no-evidence" };

/** Evidence guard: an item with no deadline, launch date or grant value was not read off a real page. */
export function hasEvidence(item: ExtractedOpportunity): boolean {
  return hasValue(item.deadline) || hasValue(item.launch_date) || hasValue(item.grant_value);
}

/**
 * Applies the three guards in order: evidence (discard), expiry (score 0), self-contradiction (cap).
 * `today` is YYYY-MM-DD in the organisation's timezone.
 */
export function applyGuards(raw: ExtractedOpportunity, today: string, opts: { requireEvidence: boolean }): GuardResult {
  if (opts.requireEvidence && !hasEvidence(raw)) return { keep: false, reason: "no-evidence" };

  const item: ExtractedOpportunity = { ...raw, fit_score: clampScore(raw.fit_score) };
  const applied: GuardedOpportunity["applied"] = [];
  const { date, rolling } = normaliseDeadline(item.deadline, today);

  // Expiry: a parsed date in the past is authoritative; without one, trust the model's flag.
  const expired = date ? date < today : !rolling && item.is_expired === true;
  if (expired) {
    if (item.fit_score !== 0) applied.push("expired");
    item.fit_score = 0;
    item.is_expired = true;
  } else if (date) {
    item.is_expired = false;
  }

  if (!expired && item.fit_score > CONTRADICTION_CAP && contradictsItself(item.fit_reason)) {
    item.fit_score = CONTRADICTION_CAP;
    applied.push("contradiction");
  }

  return {
    keep: true,
    value: { item, deadlineNorm: date, rolling: rolling || (!date && isRollingText(item.deadline)), expired, applied },
  };
}

function clampScore(n: unknown): number {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : 0;
  return Math.max(0, Math.min(100, v));
}

/** Re-notify only when the deadline really moved; a deadline the model failed to read this time is not a change. */
export function shouldRenotify(previous: string | null, next: string | null): boolean {
  return next !== null && previous !== next;
}
