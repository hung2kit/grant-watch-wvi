import type { Settings } from "../settings";

export type PageStatus = "soon" | "open" | "rolling" | "expired" | "barren";

export interface PageFinding {
  deadlineNorm: string | null;
  rolling: boolean;
  expired: boolean;
}

/** Days between two YYYY-MM-DD dates (b − a). */
function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * What a page's opportunities say about how soon it is worth reading again.
 * Most urgent wins: closing soon > open with a later deadline > rolling/undated > all expired > nothing.
 */
export function pageStatus(findings: PageFinding[], today: string, recheck: Settings["recheck"]): PageStatus {
  if (findings.length === 0) return "barren";
  const live = findings.filter((f) => !f.expired);
  if (live.length === 0) return "expired";
  if (live.some((f) => f.deadlineNorm && daysBetween(today, f.deadlineNorm) <= recheck.deadline_soon_days)) return "soon";
  if (live.some((f) => f.deadlineNorm)) return "open";
  return "rolling";
}

export function recheckDays(status: PageStatus | "rejected", recheck: Settings["recheck"]): number {
  switch (status) {
    case "soon":
      return recheck.soon_days;
    case "open":
      return recheck.open_days;
    case "rolling":
      return recheck.rolling_days;
    case "expired":
      return recheck.expired_days;
    case "barren":
    case "rejected":
      return recheck.barren_days;
  }
}

/** When to read the page again. */
export function nextRecheckAt(status: PageStatus | "rejected", now: Date, recheck: Settings["recheck"]): Date {
  return new Date(now.getTime() + recheckDays(status, recheck) * 86_400_000);
}