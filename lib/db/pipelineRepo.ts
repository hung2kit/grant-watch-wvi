import type { ExtractedOpportunity } from "../domain/opportunity";
import type { PageStatus } from "../domain/recheck";
import type { KnownPage } from "../domain/select";
import { query, queryOne, withTransaction, type Queryable } from "./client";

export interface ActiveSource {
  id: number;
  name: string;
  url: string;
  domain: string;
}

export async function activeSources(): Promise<ActiveSource[]> {
  return query<ActiveSource>("SELECT id, name, url, domain FROM sources WHERE active ORDER BY id");
}

export async function markSourcesFetched(ids: number[]): Promise<void> {
  if (ids.length) await query("UPDATE sources SET last_ok_at = now() WHERE id = ANY($1::int[])", [ids]);
}

export async function knownPages(urls: string[]): Promise<Map<string, KnownPage>> {
  if (!urls.length) return new Map();
  const rows = await query<KnownPage & { url: string }>(
    "SELECT url, snippet_hash, status, last_analyzed_at, next_recheck_at FROM pages WHERE url = ANY($1::text[])",
    [urls],
  );
  return new Map(rows.map((r) => [r.url, r]));
}

/** Records that a page was seen in search results; never touches the decision fields. */
export async function upsertSeenPages(
  pages: { url: string; sourceId: number; domain: string; title: string }[],
): Promise<void> {
  if (!pages.length) return;
  await query(
    `INSERT INTO pages (url, source_id, domain, title, last_seen_at)
     SELECT * , now() FROM unnest($1::text[], $2::int[], $3::text[], $4::text[])
     ON CONFLICT (url) DO UPDATE
       SET source_id = EXCLUDED.source_id, domain = EXCLUDED.domain, title = EXCLUDED.title, last_seen_at = now()`,
    [pages.map((p) => p.url), pages.map((p) => p.sourceId), pages.map((p) => p.domain), pages.map((p) => p.title)],
  );
}

export async function recordTriage(
  runId: number,
  rows: { url: string; title: string | null; decision: "read" | "reject" | "filtered"; reason: string | null }[],
): Promise<void> {
  if (!rows.length) return;
  await query(
    `INSERT INTO run_triage (run_id, url, title, decision, reason)
     SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[])
     ON CONFLICT (run_id, url) DO UPDATE SET decision = EXCLUDED.decision, reason = EXCLUDED.reason`,
    [runId, rows.map((r) => r.url), rows.map((r) => r.title), rows.map((r) => r.decision), rows.map((r) => r.reason)],
  );
}

export async function markRejected(
  rows: { url: string; reason: string; snippetHash: string }[],
  nextRecheckAt: Date,
): Promise<void> {
  if (!rows.length) return;
  await query(
    `UPDATE pages p SET status = 'rejected', reject_reason = r.reason, snippet_hash = r.hash, next_recheck_at = $4
     FROM unnest($1::text[], $2::text[], $3::text[]) AS r(url, reason, hash)
     WHERE p.url = r.url`,
    [rows.map((r) => r.url), rows.map((r) => r.reason), rows.map((r) => r.snippetHash), nextRecheckAt],
  );
}

export interface OpportunityWrite {
  link: string;
  payload: ExtractedOpportunity & { guards_applied: string[] };
  deadlineNorm: string | null;
  fitScore: number;
}

/**
 * Saves one page's analysis atomically: upserts its opportunities and updates the page row.
 * `notified_at` is reset only for opportunities whose deadline really moved (decided by `renotify`).
 * Returns how many opportunities were new.
 */
export async function savePageAnalysis(args: {
  pageUrl: string;
  sourceId: number;
  snippetHash: string;
  status: PageStatus;
  nextRecheckAt: Date;
  items: OpportunityWrite[];
  renotify: (previous: string | null, next: string | null) => boolean;
}): Promise<{ inserted: number; renotified: number }> {
  return withTransaction(async (db) => {
    let inserted = 0;
    let renotified = 0;
    const links = args.items.map((i) => i.link);
    const existing = new Map(
      (
        await query<{ link: string; deadline_norm: string | null }>(
          "SELECT link, deadline_norm FROM opportunities WHERE link = ANY($1::text[]) FOR UPDATE",
          [links],
          db,
        )
      ).map((r) => [r.link, r.deadline_norm]),
    );
    for (const item of args.items) {
      const isNew = !existing.has(item.link);
      const reset = !isNew && args.renotify(existing.get(item.link) ?? null, item.deadlineNorm);
      await query(
        `INSERT INTO opportunities (link, page_url, source_id, payload, deadline_norm, fit_score)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (link) DO UPDATE SET
           page_url = EXCLUDED.page_url,
           source_id = EXCLUDED.source_id,
           payload = EXCLUDED.payload,
           deadline_norm = COALESCE(EXCLUDED.deadline_norm, opportunities.deadline_norm),
           fit_score = EXCLUDED.fit_score,
           updated_at = now(),
           notified_at = CASE WHEN $7 THEN NULL ELSE opportunities.notified_at END`,
        [item.link, args.pageUrl, args.sourceId, JSON.stringify(item.payload), item.deadlineNorm, item.fitScore, reset],
        db,
      );
      if (isNew) inserted++;
      if (reset) renotified++;
    }
    await query(
      `UPDATE pages SET status = $2, reject_reason = NULL, snippet_hash = $3, last_analyzed_at = now(),
         analyze_count = analyze_count + 1, opportunity_count = $4, next_recheck_at = $5
       WHERE url = $1`,
      [args.pageUrl, args.status, args.snippetHash, args.items.length, args.nextRecheckAt],
      db,
    );
    return { inserted, renotified };
  });
}

export interface UnreportedRow {
  link: string;
  payload: ExtractedOpportunity;
  deadline_norm: string | null;
  fit_score: number;
  first_seen: string;
  source_name: string | null;
  source_url: string | null;
}

/** Opportunities not yet reported, not dismissed and not expired as of `today`. */
export async function unreportedOpportunities(today: string, db?: Queryable): Promise<UnreportedRow[]> {
  return query<UnreportedRow>(
    `SELECT o.link, o.payload, o.deadline_norm, o.fit_score, o.first_seen,
            s.name AS source_name, s.url AS source_url
     FROM opportunities o
     LEFT JOIN sources s ON s.id = o.source_id
     WHERE o.notified_at IS NULL AND o.dismissed_at IS NULL
       AND (o.deadline_norm >= $1::date OR (o.deadline_norm IS NULL AND coalesce(o.payload->>'is_expired', 'false') <> 'true'))
     ORDER BY o.link`,
    [today],
    db,
  );
}

export async function activeRecipientEmails(): Promise<string[]> {
  return (await query<{ email: string }>("SELECT email FROM recipients WHERE active ORDER BY email")).map((r) => r.email);
}

/** Marks exactly the items that were in the sent report. */
export async function markNotified(links: string[]): Promise<number> {
  if (!links.length) return 0;
  const r = await queryOne<{ n: number }>(
    `WITH u AS (
       UPDATE opportunities SET notified_at = now()
       WHERE link = ANY($1::text[]) AND notified_at IS NULL
       RETURNING 1)
     SELECT count(*)::int AS n FROM u`,
    [links],
  );
  return r?.n ?? 0;
}

/**
 * Drops the "already decided" cache for these pages so the next run treats them as due again
 * (used when a run skips email and low-fit reporting is off).
 */
export async function clearPageCache(urls: string[]): Promise<number> {
  if (!urls.length) return 0;
  const r = await queryOne<{ n: number }>(
    `WITH u AS (
       UPDATE pages SET snippet_hash = null, next_recheck_at = now()
       WHERE url = ANY($1::text[])
       RETURNING 1)
     SELECT count(*)::int AS n FROM u`,
    [urls],
  );
  return r?.n ?? 0;
}

/**
 * Full scan-cache reset: every known page is treated as unread again on the next run.
 * Does not delete opportunities or websites.
 */
export async function resetAllScanCache(db?: Queryable): Promise<number> {
  const r = await queryOne<{ n: number }>(
    `WITH u AS (
       UPDATE pages SET
         snippet_hash = null,
         next_recheck_at = now(),
         status = null,
         reject_reason = null,
         last_analyzed_at = null
       RETURNING 1)
     SELECT count(*)::int AS n FROM u`,
    [],
    db,
  );
  return r?.n ?? 0;
}

/** Load opportunities by link (includes expired / low fit — for pilot empty reports). */
export async function opportunitiesByLinks(
  links: string[],
  opts: { unnotifiedOnly?: boolean; db?: Queryable } = {},
): Promise<UnreportedRow[]> {
  if (!links.length) return [];
  return query<UnreportedRow>(
    `SELECT o.link, o.payload, o.deadline_norm, o.fit_score, o.first_seen,
            s.name AS source_name, s.url AS source_url
     FROM opportunities o
     LEFT JOIN sources s ON s.id = o.source_id
     WHERE o.dismissed_at IS NULL AND o.link = ANY($1::text[])
       AND ($2::boolean = false OR o.notified_at IS NULL)
     ORDER BY o.link`,
    [links, opts.unnotifiedOnly === true],
    opts.db,
  );
}
