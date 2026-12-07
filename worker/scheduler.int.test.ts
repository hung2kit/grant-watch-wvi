import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { formatInTimeZone } from "date-fns-tz";
import type { PgBoss } from "pg-boss";
import { closePool, query, queryOne } from "../lib/db/client";
import { localDate, zonedTimeToUtc } from "../lib/domain/schedule";
import { getBoss } from "../lib/queue";
import { createRun, RunInProgressError, type RunRow } from "../lib/runs";
import { executeRun } from "./execute";
import { tick } from "./tick";

const TZ = "Asia/Ho_Chi_Minh";
let boss: PgBoss;

async function setSchedule(atTime: string, everyNDays = 2, enabled = true) {
  await query(
    `UPDATE settings SET doc = jsonb_set(doc, '{schedule}', $1::jsonb), updated_at = now() - interval '30 days'`,
    [JSON.stringify({ every_n_days: everyNDays, at_time: atTime, timezone: TZ, enabled })],
  );
}

beforeAll(async () => {
  boss = await getBoss("web");
});

afterAll(async () => {
  await boss.stop({ graceful: false });
  await closePool();
});

beforeEach(async () => {
  await query("TRUNCATE runs RESTART IDENTITY CASCADE");
  await boss.deleteAllJobs();
});

describe("schedule tick", () => {
  it("two ticks inside one cycle produce exactly one run", async () => {
    const now = new Date();
    // Today's slot was five minutes ago; the previous scheduled run was the same slot two days earlier.
    const slotTime = formatInTimeZone(new Date(now.getTime() - 5 * 60_000), TZ, "HH:mm");
    const todaySlot = zonedTimeToUtc(localDate(now, TZ), slotTime, TZ);
    await setSchedule(slotTime, 2);
    await query(
      `INSERT INTO runs (trigger, config_snapshot, status, scheduled_for, started_at, finished_at)
       SELECT 'schedule', doc, 'success', $1, $1, $1 FROM settings`,
      [new Date(todaySlot.getTime() - 2 * 86_400_000)],
    );

    const first = await tick(boss, now);
    const [second, third] = await Promise.all([
      tick(boss, new Date(now.getTime() + 4 * 60_000)),
      tick(boss, new Date(now.getTime() + 4 * 60_000)),
    ]);
    expect(first).toMatchObject({ kind: "created", slot: todaySlot.toISOString() });
    expect([second.kind, third.kind]).not.toContain("created");

    const created = await query<RunRow>("SELECT * FROM runs WHERE scheduled_for = $1", [todaySlot]);
    expect(created).toHaveLength(1);
    expect(created[0]!.config_snapshot).toMatchObject({ schedule: { at_time: slotTime, timezone: TZ } });

    // After the run finishes, later ticks in the same cycle create nothing.
    await executeRun(created[0]!.id);
    expect((await tick(boss, new Date(now.getTime() + 9 * 60_000))).kind).toBe("not-due");
    // Even a caller holding a stale view of the schedule cannot create the slot twice (unique index).
    expect(await createRun(boss, { trigger: "schedule", scheduledFor: todaySlot })).toBeNull();
    expect(await query("SELECT 1 FROM runs WHERE scheduled_for = $1", [todaySlot])).toHaveLength(1);
  });

  it("does nothing when the schedule is off", async () => {
    await setSchedule("00:00", 1, false);
    expect((await tick(boss)).kind).toBe("not-due");
    expect(await query("SELECT 1 FROM runs")).toHaveLength(0);
  });
});

describe("run lifecycle", () => {
  it("executes a run to a terminal state", async () => {
    await query("UPDATE sources SET active = false");
    const run = (await createRun(boss, { trigger: "manual:test@example.org" }))!;
    expect(run.status).toBe("running");
    await executeRun(run.id);
    const done = await queryOne<RunRow>("SELECT * FROM runs WHERE id = $1", [run.id]);
    expect(done!.status).toBe("skipped");
    expect(done!.error).toMatch(/No active websites/);
    expect(done!.finished_at).not.toBeNull();
  });

  it("refuses to start a second run while one is in progress", async () => {
    await createRun(boss, { trigger: "manual:a@example.org" });
    await expect(createRun(boss, { trigger: "manual:b@example.org" })).rejects.toBeInstanceOf(RunInProgressError);
  });

  it("a run left behind by a killed worker is marked failed by the next tick", async () => {
    await setSchedule("00:00", 1, false);
    // What a killed worker leaves: status running, heartbeat stopped five minutes ago.
    const orphan = await queryOne<{ id: number }>(
      `INSERT INTO runs (trigger, config_snapshot, status, started_at, heartbeat_at)
       SELECT 'schedule', doc, 'running', now() - interval '10 minutes', now() - interval '5 minutes' FROM settings
       RETURNING id`,
    );
    await tick(boss);
    const row = await queryOne<RunRow>("SELECT * FROM runs WHERE id = $1", [orphan!.id]);
    expect(row!.status).toBe("failed");
    expect(row!.error).toMatch(/stopped responding/);
    // and it no longer blocks new runs
    await expect(createRun(boss, { trigger: "manual:test@example.org" })).resolves.not.toBeNull();
  });

  it("a run past its time limit is marked failed even if its heartbeat is fresh", async () => {
    await setSchedule("00:00", 1, false);
    const stuck = await queryOne<{ id: number }>(
      `INSERT INTO runs (trigger, config_snapshot, status, started_at, heartbeat_at)
       SELECT 'schedule', doc, 'running', now() - interval '3 hours', now() FROM settings RETURNING id`,
    );
    await tick(boss);
    const row = await queryOne<RunRow>("SELECT * FROM runs WHERE id = $1", [stuck!.id]);
    expect(row!.status).toBe("failed");
    expect(row!.error).toMatch(/time limit of 120 minutes/);
  });

  it("does not overwrite a run another process already finished", async () => {
    const run = (await createRun(boss, { trigger: "manual:test@example.org" }))!;
    await query("UPDATE runs SET status = 'failed', error = 'marked by tick' WHERE id = $1", [run.id]);
    await executeRun(run.id);
    const row = await queryOne<RunRow>("SELECT * FROM runs WHERE id = $1", [run.id]);
    expect(row!.status).toBe("failed");
    expect(row!.error).toBe("marked by tick");
  });
});
