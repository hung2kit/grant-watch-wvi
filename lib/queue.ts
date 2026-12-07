import { PgBoss, type Db } from "pg-boss";
import type { PoolClient } from "pg";

export const QUEUE = {
  /** Fires every ten minutes and asks whether a scheduled run is due. */
  tick: "schedule-tick",
  /** Executes one run; `singleton` means at most one is active across all workers. */
  execute: "run-execute",
} as const;

export const TICK_CRON = "*/10 * * * *";
/** Upper bound for a single run job; the run's own timeout (settings) is enforced inside the job. */
export const EXECUTE_EXPIRE_SECONDS = 13 * 60 * 60;

export interface ExecuteJobData {
  runId: number;
}

const globalForBoss = globalThis as unknown as { __gwBoss?: Promise<PgBoss> };

/**
 * A started pg-boss instance. The worker passes `{ schedule: true }`; the web app only sends jobs,
 * so it runs with scheduling and maintenance off.
 */
export function getBoss(role: "worker" | "web"): Promise<PgBoss> {
  if (!globalForBoss.__gwBoss) {
    globalForBoss.__gwBoss = (async () => {
      const connectionString = process.env.DATABASE_URL;
      if (!connectionString) throw new Error("DATABASE_URL is not set");
      const boss = new PgBoss({
        connectionString,
        max: role === "worker" ? 4 : 2,
        schedule: role === "worker",
        supervise: role === "worker",
      });
      boss.on("error", (err) => console.error(`[pg-boss:${role}]`, err));
      await boss.start();
      await ensureQueues(boss);
      return boss;
    })().catch((err) => {
      globalForBoss.__gwBoss = undefined;
      throw err;
    });
  }
  return globalForBoss.__gwBoss;
}

export async function ensureQueues(boss: PgBoss): Promise<void> {
  const existing = new Set((await boss.getQueues()).map((q) => q.name));
  if (!existing.has(QUEUE.tick)) {
    await boss.createQueue(QUEUE.tick, {
      policy: "exclusive",
      retryLimit: 2,
      retryDelay: 30,
      retryBackoff: true,
      expireInSeconds: 5 * 60,
    });
  }
  if (!existing.has(QUEUE.execute)) {
    await boss.createQueue(QUEUE.execute, {
      policy: "singleton",
      retryLimit: 0,
      expireInSeconds: EXECUTE_EXPIRE_SECONDS,
      heartbeatSeconds: 60,
    });
  }
}

/** Adapts a pg transaction client so pg-boss writes its job inside the caller's transaction. */
export function txDb(client: PoolClient): Db {
  return { executeSql: (text, values) => client.query(text, values as unknown[]) };
}
