import { ConfigError } from "../lib/config";
import { query, queryOne } from "../lib/db/client";
import { SerperError } from "../lib/services/serper";
import { HEARTBEAT_INTERVAL_SECONDS, type RunRow } from "../lib/runs";
import { settingsSchema } from "../lib/settings";
import { runPipeline, type PipelineResult } from "./pipeline";

export class RunAbortedError extends Error {}

const CANCEL_POLL_SECONDS = 5;

/**
 * Executes one run row end to end. Owns the heartbeat and the run timeout, and always leaves the row
 * in a terminal state — unless another process already did (then it does not overwrite it).
 */
export async function executeRun(runId: number, outerSignal?: AbortSignal): Promise<void> {
  const run = await queryOne<RunRow>(
    "UPDATE runs SET heartbeat_at = now(), progress = $2 WHERE id = $1 AND status = 'running' RETURNING *",
    [runId, "Starting…"],
  );
  if (!run) {
    console.log(`[run ${runId}] not in running state any more; nothing to do`);
    return;
  }

  const controller = new AbortController();
  const abort = (reason: string) => {
    if (!controller.signal.aborted) controller.abort(new RunAbortedError(reason));
  };
  outerSignal?.addEventListener("abort", () => abort("The worker was stopped during this run."), { once: true });

  let timeout: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let cancelPoll: ReturnType<typeof setInterval> | undefined;

  const watchStatus = () => {
    queryOne<{ status: string }>("SELECT status FROM runs WHERE id = $1", [runId])
      .then((r) => {
        if (!r || r.status === "running") return;
        abort(
          r.status === "cancelled"
            ? "This run was cancelled."
            : "The run was marked finished by another process.",
        );
      })
      .catch((err) => console.error(`[run ${runId}] status poll failed`, err));
  };

  try {
    const settings = settingsSchema.parse(run.config_snapshot);
    const elapsedMs = Date.now() - new Date(run.started_at).getTime();
    const timeoutMs = Math.max(0, settings.limits.run_timeout_minutes * 60_000 - elapsedMs);
    timeout = setTimeout(
      () => abort(`The run exceeded its time limit of ${settings.limits.run_timeout_minutes} minutes and was stopped.`),
      timeoutMs,
    );

    heartbeat = setInterval(() => {
      queryOne<{ status: string }>(
        "UPDATE runs SET heartbeat_at = now() WHERE id = $1 AND status = 'running' RETURNING status",
        [runId],
      )
        .then((r) => {
          if (!r) watchStatus();
        })
        .catch((err) => console.error(`[run ${runId}] heartbeat failed`, err));
    }, HEARTBEAT_INTERVAL_SECONDS * 1000);

    cancelPoll = setInterval(watchStatus, CANCEL_POLL_SECONDS * 1000);

    console.log(`[run ${runId}] started (${run.trigger})`);
    const result: PipelineResult = await runPipeline({ runId, settings, signal: controller.signal });
    await query(
      `UPDATE runs SET status = $2, finished_at = now(), error = $3, progress = null,
         sites_scanned = $4, pages_analyzed = $5, opportunities_found = $6, opportunities_new = $7,
         email_sent_at = $8, recipients_count = $9, cost_estimate_usd = $10
       WHERE id = $1 AND status = 'running'`,
      [
        runId,
        result.status,
        result.note ?? null,
        result.sitesScanned,
        result.pagesAnalyzed,
        result.opportunitiesFound,
        result.opportunitiesNew,
        result.emailSentAt,
        result.recipientsCount,
        result.costUsd,
      ],
    );
    console.log(`[run ${runId}] ${result.status}`);
  } catch (err) {
    const reason = controller.signal.aborted
      ? (controller.signal.reason as Error).message
      : err instanceof Error
        ? err.message
        : String(err);
    const expected = controller.signal.aborted || err instanceof ConfigError || err instanceof SerperError;
    console.error(`[run ${runId}] failed: ${reason}`, ...(expected ? [] : [err]));
    // Do not overwrite cancelled (or any other terminal state set by the API / another process).
    await query(
      `UPDATE runs SET status = 'failed', finished_at = now(), error = $2, progress = null
       WHERE id = $1 AND status = 'running'`,
      [runId, reason.slice(0, 4000)],
    );
  } finally {
    if (timeout) clearTimeout(timeout);
    if (heartbeat) clearInterval(heartbeat);
    if (cancelPoll) clearInterval(cancelPoll);
  }
}
