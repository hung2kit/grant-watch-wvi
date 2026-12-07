import { writeAudit } from "../audit";
import { settingsSchema, type Settings, type SettingsRecord } from "../settings";
import { localDate, type ScheduleContext } from "../domain/schedule";
import { queryOne, withTransaction, type Queryable } from "./client";

export class SettingsConflictError extends Error {
  constructor(
    public current: { version: number; updated_at: string | null; updated_by: string | null },
  ) {
    super("Settings were changed by someone else.");
  }
}

export async function getSettings(db?: Queryable): Promise<SettingsRecord> {
  const row = await queryOne<{ doc: unknown; version: number; updated_at: string | null; updated_by: string | null }>(
    "SELECT doc, version, updated_at, updated_by FROM settings WHERE id = 1",
    [],
    db,
  );
  if (!row) throw new Error("The settings row is missing. Run `npm run migrate`.");
  const parsed = settingsSchema.safeParse(row.doc);
  if (!parsed.success) {
    throw new Error(`Stored settings are invalid: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  }
  return { doc: parsed.data, version: row.version, updated_at: row.updated_at, updated_by: row.updated_by };
}

/** Saves only if `version` is still current; otherwise throws SettingsConflictError. */
export async function saveSettings(doc: Settings, version: number, actor: string): Promise<SettingsRecord> {
  return withTransaction(async (db) => {
    const before = await queryOne<{ doc: Settings; version: number; updated_at: string; updated_by: string | null }>(
      "SELECT doc, version, updated_at, updated_by FROM settings WHERE id = 1 FOR UPDATE",
      [],
      db,
    );
    if (!before) throw new Error("The settings row is missing. Run `npm run migrate`.");
    if (before.version !== version) throw new SettingsConflictError(before);

    const after = (await queryOne<SettingsRecord>(
      `UPDATE settings SET doc = $1, version = version + 1, updated_at = now(), updated_by = $2
       WHERE id = 1 AND version = $3
       RETURNING doc, version, updated_at, updated_by`,
      [JSON.stringify(doc), actor, version],
      db,
    ))!;
    await writeAudit(db, {
      actor,
      entity: "settings",
      entityId: "1",
      action: "update",
      before: before.doc,
      after: after.doc,
    });
    return after;
  });
}

/** Today's date (YYYY-MM-DD) in the organisation's schedule timezone. */
export async function orgToday(db?: Queryable): Promise<string> {
  return localDate(new Date(), (await getSettings(db)).doc.schedule.timezone);
}

export async function getScheduleContext(db?: Queryable): Promise<ScheduleContext> {
  const row = await queryOne<{ last_slot: string | null; since: string }>(
    `SELECT (SELECT max(scheduled_for) FROM runs) AS last_slot,
            (SELECT coalesce(updated_at, now()) FROM settings WHERE id = 1) AS since`,
    [],
    db,
  );
  return {
    lastSlot: row?.last_slot ? new Date(row.last_slot) : null,
    since: row ? new Date(row.since) : new Date(),
  };
}
