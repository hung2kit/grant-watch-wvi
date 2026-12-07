import { writeAudit } from "../audit";
import {
  DEFAULT_SMTP_SETTINGS,
  smtpConfigured,
  smtpSettingsSchema,
  type SmtpSettings,
  type SmtpSettingsRecord,
} from "../smtp/config";
import { queryOne, withTransaction, type Queryable } from "./client";

export class SmtpSettingsConflictError extends Error {
  constructor(
    public current: { version: number; updated_at: string | null; updated_by: string | null },
  ) {
    super("SMTP settings were changed by someone else.");
  }
}

function parseDoc(raw: unknown): SmtpSettings {
  const merged = { ...DEFAULT_SMTP_SETTINGS, ...(typeof raw === "object" && raw ? raw : {}) };
  const parsed = smtpSettingsSchema.safeParse(merged);
  if (!parsed.success) {
    throw new Error(`Stored SMTP settings are invalid: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  }
  return parsed.data;
}

export async function getSmtpSettings(db?: Queryable): Promise<SmtpSettingsRecord> {
  const row = await queryOne<{ doc: unknown; version: number; updated_at: string | null; updated_by: string | null }>(
    "SELECT doc, version, updated_at, updated_by FROM smtp_settings WHERE id = 1",
    [],
    db,
  );
  if (!row) throw new Error("The SMTP settings row is missing. Run `npm run migrate`.");
  return { doc: parseDoc(row.doc), version: row.version, updated_at: row.updated_at, updated_by: row.updated_by };
}

export async function saveSmtpSettings(
  doc: SmtpSettings,
  version: number,
  actor: string,
  keepPassword: boolean,
): Promise<SmtpSettingsRecord> {
  return withTransaction(async (db) => {
    const before = await queryOne<{ doc: unknown; version: number; updated_at: string; updated_by: string | null }>(
      "SELECT doc, version, updated_at, updated_by FROM smtp_settings WHERE id = 1 FOR UPDATE",
      [],
      db,
    );
    if (!before) throw new Error("The SMTP settings row is missing. Run `npm run migrate`.");
    if (before.version !== version) throw new SmtpSettingsConflictError(before);

    const previous = parseDoc(before.doc);
    const next: SmtpSettings = {
      ...doc,
      password: keepPassword || !doc.password ? previous.password : doc.password,
    };

    const after = (await queryOne<SmtpSettingsRecord>(
      `UPDATE smtp_settings SET doc = $1, version = version + 1, updated_at = now(), updated_by = $2
       WHERE id = 1 AND version = $3
       RETURNING doc, version, updated_at, updated_by`,
      [JSON.stringify(next), actor, version],
      db,
    ))!;
    after.doc = parseDoc(after.doc);

    const redact = (d: SmtpSettings) => ({ ...d, password: d.password ? "••••••••" : "" });
    await writeAudit(db, {
      actor,
      entity: "smtp_settings",
      entityId: "1",
      action: "update",
      before: redact(previous),
      after: redact(after.doc),
    });
    return after;
  });
}

/** Prefer DB SMTP when configured; otherwise fall back to worker env. */
export async function resolveSmtpForSending(): Promise<SmtpSettings | null> {
  try {
    const rec = await getSmtpSettings();
    if (smtpConfigured(rec.doc) && (rec.doc.auth === "none" || rec.doc.password || rec.doc.username)) {
      return rec.doc;
    }
  } catch {
    // table missing or invalid — fall through to env
  }
  return null;
}
