import type { PgBoss } from "pg-boss";
import { query, queryOne, withTransaction, type Queryable } from "./db/client";
import { getSettings } from "./db/settings";
import { QUEUE, txDb, type ExecuteJobData } from "./queue";

/** A running row without a heartbeat for this long belongs to a worker that died. */
export const HEARTBEAT_STALE_SECONDS = 180;
export const HEARTBEAT_INTERVAL_SECONDS = 30;
const RUN_LOCK_KEY = 727_002;

export interface RunRow {
  id: number;
  started_at: string;
  finished_at: string | null;
  status: "running" | "success" | "failed" | "skipped" | "cancelled";
  trigger: string;
  config_snapshot: unknown;
  scheduled_for: string | null;
  heartbeat_at: string | null;
  sites_scanned: number | null;
  pages_analyzed: number | null;
  opportunities_found: number | null;
  opportunities_new: number | null;
  email_sent_at: string | null;
  recipients_count: number | null;
  cost_estimate_usd: number | null;
  error: string | null;
  /** Short stage line while running; cleared when the run finishes. */
  progress: string | null;
}

export type RunCounters = {
  sites_scanned?: number;
  pages_analyzed?: number;
  opportunities_found?: number;
  opportunities_new?: number;
};

/** Updates the live progress line (and optional counters) if the run is still running. */
export async function setRunProgress(runId: number, progress: string, counters?: RunCounters): Promise<void> {
  await query(
    `UPDATE runs SET progress = $2, heartbeat_at = now(),
       sites_scanned = coalesce($3, sites_scanned),
       pages_analyzed = coalesce($4, pages_analyzed),
       opportunities_found = coalesce($5, opportunities_found),
       opportunities_new = coalesce($6, opportunities_new)
     WHERE id = $1 AND status = 'running'`,
    [
      runId,
      progress.slice(0, 500),
      counters?.sites_scanned ?? null,
      counters?.pages_analyzed ?? null,
      counters?.opportunities_found ?? null,
      counters?.opportunities_new ?? null,
    ],
  );
}

/**
 * Marks a running run as cancelled. The worker notices on the next status poll and aborts.
 * Returns null if the run was not running.
 */
export async function cancelRun(runId: number, actor: string): Promise<RunRow | null> {
  return queryOne<RunRow>(
    `UPDATE runs SET status = 'cancelled', finished_at = now(), progress = null,
       error = $2
     WHERE id = $1 AND status = 'running'
     RETURNING *`,
    [runId, `Cancelled by ${actor}.`],
  );
}

/**
 * Fails runs that can no longer finish: past their own timeout, or whose worker stopped heartbeating.
 * Returns the ids it failed.
 */
export async function failStaleRuns(db?: Queryable): Promise<number[]> {
  const rows = await query<{ id: number }>(
    `UPDATE runs SET status = 'failed', finished_at = now(),
       error = CASE
         WHEN started_at < now() - make_interval(mins => coalesce((config_snapshot->'limits'->>'run_timeout_minutes')::int, 120))
           THEN 'The run exceeded its time limit of ' || coalesce(config_snapshot->'limits'->>'run_timeout_minutes', '120') || ' minutes and was stopped.'
         ELSE 'The worker stopped responding during this run (it may have been restarted or killed).'
       END
     WHERE status = 'running' AND (
       started_at < now() - make_interval(mins => coalesce((config_snapshot->'limits'->>'run_timeout_minutes')::int, 120))
       OR coalesce(heartbeat_at, started_at) < now() - make_interval(secs => $1)
     )
     RETURNING id`,
    [HEARTBEAT_STALE_SECONDS],
    db,
  );
  return rows.map((r) => r.id);
}

export class RunInProgressError extends Error {
  constructor(public run: Pick<RunRow, "id" | "started_at" | "trigger">) {
    super(`Run ${run.id} is already in progress.`);
  }
}

/**
 * Creates a run row and its execute job in one transaction, under a lock that serialises every
 * caller (cron ticks, "Run now", several workers). Refuses while another run is in progress.
 * For scheduled runs, returns null if a run for that slot already exists.
 */
export async function createRun(
  boss: PgBoss,
  opts: { trigger: string; scheduledFor?: Date },
): Promise<RunRow | null> {
  return withTransaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock($1)", [RUN_LOCK_KEY]);
    await failStaleRuns(db);
    const active = await queryOne<RunRow>(
      "SELECT id, started_at, trigger FROM runs WHERE status = 'running' ORDER BY id LIMIT 1",
      [],
      db,
    );
    if (active) throw new RunInProgressError(active);

    const settings = await getSettings(db);
    const run = await queryOne<RunRow>(
      `INSERT INTO runs (trigger, config_snapshot, scheduled_for, heartbeat_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (scheduled_for) WHERE scheduled_for IS NOT NULL DO NOTHING
       RETURNING *`,
      [opts.trigger, JSON.stringify(settings.doc), opts.scheduledFor ?? null],
      db,
    );
    if (!run) return null;
    const data: ExecuteJobData = { runId: run.id };
    await boss.send(QUEUE.execute, data, { db: txDb(db) });
    return run;
  });
}
