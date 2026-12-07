export type FitLevel = "high" | "medium" | "low";

export const FIT_HIGH = 75;
export const FIT_MEDIUM = 55;
export const FEATURED_COUNT = 5;

export function fitLevel(score: number): FitLevel {
  if (score >= FIT_HIGH) return "high";
  if (score >= FIT_MEDIUM) return "medium";
  return "low";
}

export interface Rankable {
  link: string;
  fit_score: number;
  deadline_norm: string | null;
}

/** Report order: best fit first, then the sooner deadline (undated last), then link. Same data, same order. */
export function compareForReport(a: Rankable, b: Rankable): number {
  if (a.fit_score !== b.fit_score) return b.fit_score - a.fit_score;
  if (a.deadline_norm !== b.deadline_norm) {
    if (a.deadline_norm === null) return 1;
    if (b.deadline_norm === null) return -1;
    return a.deadline_norm < b.deadline_norm ? -1 : 1;
  }
  return a.link < b.link ? -1 : a.link > b.link ? 1 : 0;
}

/** Splits unreported items into up to five featured matches (at or above the threshold) and the rest. */
export function splitForReport<T extends Rankable>(items: T[], minFitToFeature: number): { featured: T[]; others: T[] } {
  const ordered = [...items].sort(compareForReport);
  const featured = ordered.filter((i) => i.fit_score >= minFitToFeature).slice(0, FEATURED_COUNT);
  const chosen = new Set(featured.map((f) => f.link));
  return { featured, others: ordered.filter((i) => !chosen.has(i.link)) };
}
