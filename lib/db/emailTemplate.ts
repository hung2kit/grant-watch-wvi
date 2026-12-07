import { writeAudit } from "../audit";
import {
  DEFAULT_EMAIL_TEMPLATE,
  emailTemplateSchema,
  type EmailTemplate,
  type EmailTemplateRecord,
} from "../email/template";
import { queryOne, withTransaction, type Queryable } from "./client";

export class EmailTemplateConflictError extends Error {
  constructor(
    public current: { version: number; updated_at: string | null; updated_by: string | null },
  ) {
    super("The email template was changed by someone else.");
  }
}

export async function getEmailTemplate(db?: Queryable): Promise<EmailTemplateRecord> {
  const row = await queryOne<{ doc: unknown; version: number; updated_at: string | null; updated_by: string | null }>(
    "SELECT doc, version, updated_at, updated_by FROM email_template WHERE id = 1",
    [],
    db,
  );
  if (!row) throw new Error("The email template row is missing. Run `npm run migrate`.");
  const merged = {
    ...DEFAULT_EMAIL_TEMPLATE,
    ...(typeof row.doc === "object" && row.doc ? row.doc : {}),
    html_body:
      typeof row.doc === "object" && row.doc && typeof (row.doc as { html_body?: unknown }).html_body === "string"
        && (row.doc as { html_body: string }).html_body.length >= 200
        ? (row.doc as { html_body: string }).html_body
        : DEFAULT_EMAIL_TEMPLATE.html_body,
  };
  const parsed = emailTemplateSchema.safeParse(merged);
  if (!parsed.success) {
    throw new Error(`Stored email template is invalid: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  }
  return { doc: parsed.data, version: row.version, updated_at: row.updated_at, updated_by: row.updated_by };
}

export async function saveEmailTemplate(doc: EmailTemplate, version: number, actor: string): Promise<EmailTemplateRecord> {
  return withTransaction(async (db) => {
    const before = await queryOne<{ doc: EmailTemplate; version: number; updated_at: string; updated_by: string | null }>(
      "SELECT doc, version, updated_at, updated_by FROM email_template WHERE id = 1 FOR UPDATE",
      [],
      db,
    );
    if (!before) throw new Error("The email template row is missing. Run `npm run migrate`.");
    if (before.version !== version) throw new EmailTemplateConflictError(before);

    const after = (await queryOne<EmailTemplateRecord>(
      `UPDATE email_template SET doc = $1, version = version + 1, updated_at = now(), updated_by = $2
       WHERE id = 1 AND version = $3
       RETURNING doc, version, updated_at, updated_by`,
      [JSON.stringify(doc), actor, version],
      db,
    ))!;
    await writeAudit(db, {
      actor,
      entity: "email_template",
      entityId: "1",
      action: "update",
      before: before.doc,
      after: after.doc,
    });
    return after;
  });
}
