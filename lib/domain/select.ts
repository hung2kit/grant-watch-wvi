/** What we already know about a page, from the pages table. */
export interface KnownPage {
  snippet_hash: string | null;
  status: string | null;
  last_analyzed_at: string | null;
  next_recheck_at: string | null;
}

export type Freshness =
  | { kind: "new" }
  | { kind: "changed" }
  | { kind: "due"; overdueMs: number }
  | { kind: "unchanged" };

/**
 * Whether a discovered page needs a decision this run. A page is new until something was decided about it
 * (rejected at triage or read); changed when its search snippet differs from the one that decision was
 * based on; due when its recheck time has passed.
 */
export function classifyPage(known: KnownPage | undefined, hash: string, now: Date): Freshness {
  if (!known || (known.status === null && known.last_analyzed_at === null)) return { kind: "new" };
  if (known.snippet_hash !== null && known.snippet_hash !== hash) return { kind: "changed" };
  if (known.next_recheck_at !== null) {
    const overdueMs = now.getTime() - new Date(known.next_recheck_at).getTime();
    if (overdueMs >= 0) return { kind: "due", overdueMs };
  }
  return { kind: "unchanged" };
}

const RANK = { new: 0, changed: 1, due: 2, unchanged: 3 } as const;

/**
 * Orders pages for reading: new, then changed, then longest overdue, then URL. The URL tiebreak makes
 * the chosen subset deterministic when there are more candidates than the per-run limit.
 */
export function selectPages<T extends { url: string; freshness: Freshness }>(pages: T[], limit: number): T[] {
  return pages
    .filter((p) => p.freshness.kind !== "unchanged")
    .sort((a, b) => {
      const r = RANK[a.freshness.kind] - RANK[b.freshness.kind];
      if (r !== 0) return r;
      if (a.freshness.kind === "due" && b.freshness.kind === "due") {
        const d = b.freshness.overdueMs - a.freshness.overdueMs;
        if (d !== 0) return d;
      }
      return a.url < b.url ? -1 : a.url > b.url ? 1 : 0;
    })
    .slice(0, Math.max(0, limit));
}
