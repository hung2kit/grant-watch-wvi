import type { RunRow } from "../runs";
import { query, queryOne } from "./client";

export type RunSummary = Omit<RunRow, "config_snapshot">;

const SUMMARY_COLUMNS = `id, started_at, finished_at, status, trigger, scheduled_for, heartbeat_at,
  sites_scanned, pages_analyzed, opportunities_found, opportunities_new,
  email_sent_at, recipients_count, cost_estimate_usd, error, progress`;

export async function listRuns(page: number, pageSize: number): Promise<{ rows: RunSummary[]; total: number }> {
  const [rows, count] = await Promise.all([
    query<RunSummary>(`SELECT ${SUMMARY_COLUMNS} FROM runs ORDER BY id DESC LIMIT $1 OFFSET $2`, [
      pageSize,
      (page - 1) * pageSize,
    ]),
    queryOne<{ n: number }>("SELECT count(*)::int AS n FROM runs"),
  ]);
  return { rows, total: count?.n ?? 0 };
}

export async function recentRuns(limit: number): Promise<RunSummary[]> {
  return query<RunSummary>(`SELECT ${SUMMARY_COLUMNS} FROM runs ORDER BY id DESC LIMIT $1`, [limit]);
}

export interface TriageEntry {
  url: string;
  title: string | null;
  decision: "read" | "reject" | "filtered";
  reason: string | null;
}

export const TRIAGE_LIMIT = 1000;

export async function getRunDetail(
  id: number,
): Promise<{ run: RunRow; triage: TriageEntry[]; triageCounts: Record<TriageEntry["decision"], number> } | null> {
  const run = await queryOne<RunRow>("SELECT * FROM runs WHERE id = $1", [id]);
  if (!run) return null;
  const [triage, counts] = await Promise.all([
    query<TriageEntry>(
      `SELECT url, title, decision, reason FROM run_triage WHERE run_id = $1
       ORDER BY CASE decision WHEN 'reject' THEN 0 WHEN 'filtered' THEN 1 ELSE 2 END, url
       LIMIT ${TRIAGE_LIMIT}`,
      [id],
    ),
    query<{ decision: TriageEntry["decision"]; n: number }>(
      "SELECT decision, count(*)::int AS n FROM run_triage WHERE run_id = $1 GROUP BY decision",
      [id],
    ),
  ]);
  const triageCounts = { read: 0, reject: 0, filtered: 0 };
  for (const c of counts) triageCounts[c.decision] = c.n;
  return { run, triage, triageCounts };
}
