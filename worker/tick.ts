import type { PgBoss } from "pg-boss";
import { getScheduleContext, getSettings } from "../lib/db/settings";
import { dueSlot } from "../lib/domain/schedule";
import { getPool } from "../lib/db/client";
import { createRun, failStaleRuns, RunInProgressError } from "../lib/runs";

export type TickOutcome =
  | { kind: "created"; runId: number; slot: string }
  | { kind: "not-due" }
  | { kind: "already-created"; slot: string }
  | { kind: "busy"; runId: number; slot: string };

/** Is a scheduled run due? If so, create it. Safe to call any number of times, from any number of workers. */
export async function tick(boss: PgBoss, now = new Date()): Promise<TickOutcome> {
  const failed = await failStaleRuns(getPool());
  if (failed.length) console.warn(`[tick] marked stale runs failed: ${failed.join(", ")}`);

  const [settings, ctx] = await Promise.all([getSettings(), getScheduleContext()]);
  const slot = dueSlot(settings.doc.schedule, ctx, now);
  if (!slot) return { kind: "not-due" };

  try {
    const run = await createRun(boss, { trigger: "schedule", scheduledFor: slot });
    if (!run) return { kind: "already-created", slot: slot.toISOString() };
    console.log(`[tick] created scheduled run ${run.id} for slot ${slot.toISOString()}`);
    return { kind: "created", runId: run.id, slot: slot.toISOString() };
  } catch (err) {
    if (err instanceof RunInProgressError) {
      // The slot stays due; the next tick creates it once the current run has finished.
      console.log(`[tick] slot ${slot.toISOString()} is due but run ${err.run.id} is still in progress`);
      return { kind: "busy", runId: err.run.id, slot: slot.toISOString() };
    }
    throw err;
  }
}
