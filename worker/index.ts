import { closePool } from "../lib/db/client";
import { loadEnv } from "../lib/env";
import { getBoss, QUEUE, TICK_CRON, type ExecuteJobData } from "../lib/queue";
import { failStaleRuns } from "../lib/runs";
import { executeRun } from "./execute";
import { tick } from "./tick";

loadEnv();

const shutdown = new AbortController();

async function main() {
  const boss = await getBoss("worker");

  // Clear runs left "running" after a previous worker died, before claiming new jobs.
  const stale = await failStaleRuns();
  if (stale.length) console.log(`[worker] marked stale run(s) failed: ${stale.join(", ")}`);

  await boss.schedule(QUEUE.tick, TICK_CRON, null, { tz: "UTC" });

  await boss.work(QUEUE.tick, async () => {
    const outcome = await tick(boss);
    if (outcome.kind !== "not-due") console.log(`[tick] ${JSON.stringify(outcome)}`);
    return outcome;
  });

  await boss.work<ExecuteJobData>(QUEUE.execute, { pollingIntervalSeconds: 5 }, async ([job]) => {
    if (!job) return;
    const signal = AbortSignal.any([job.signal, shutdown.signal]);
    await executeRun(job.data.runId, signal);
  });

  // Evaluate once at startup so a restart catches up (and clears dead runs) without waiting for the cron.
  await boss.send(QUEUE.tick, { reason: "startup" });
  console.log(`[worker] ready — checking the schedule on "${TICK_CRON}" (UTC)`);

  const stop = async (sig: string) => {
    if (shutdown.signal.aborted) return;
    console.log(`[worker] ${sig} received, stopping`);
    shutdown.abort();
    await boss.stop({ graceful: true, timeout: 30_000 }).catch((err) => console.error(err));
    await closePool();
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch(async (err) => {
  console.error("[worker] fatal", err);
  await closePool().catch(() => {});
  process.exit(1);
});
