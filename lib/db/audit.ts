import { z } from "zod";
import { query, queryOne } from "./client";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

export const auditQuery = z
  .object({
    entity: z.enum(["source", "recipient", "settings", "opportunity", "email_template", "smtp_settings", "user"]).optional(),
    actor: z.string().trim().max(200).optional(),
    action: z.string().trim().max(50).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(10).max(100).default(50),
  })
  .strict();

export type AuditQuery = z.infer<typeof auditQuery>;

export interface AuditRow {
  id: number;
  at: string;
  actor: string;
  entity: string;
  entity_id: string | null;
  action: string;
  before: unknown;
  after: unknown;
}

/** Date bounds are whole days in the organisation's timezone. */
export async function listAudit(f: AuditQuery, timezone: string): Promise<{ rows: AuditRow[]; total: number; actors: string[] }> {
  const c: string[] = [];
  const p: unknown[] = [];
  const add = (v: unknown) => {
    p.push(v);
    return `$${p.length}`;
  };
  if (f.entity) c.push(`entity = ${add(f.entity)}`);
  if (f.actor) c.push(`actor = ${add(f.actor)}`);
  if (f.action) c.push(`action = ${add(f.action)}`);
  if (f.from) c.push(`at >= (${add(f.from)}::date::timestamp AT TIME ZONE ${add(timezone)})`);
  if (f.to) c.push(`at < ((${add(f.to)}::date + 1)::timestamp AT TIME ZONE ${add(timezone)})`);
  const where = c.length ? `WHERE ${c.join(" AND ")}` : "";
  const [rows, count, actors] = await Promise.all([
    query<AuditRow>(
      `SELECT id, at, actor, entity, entity_id, action, before, after FROM audit_log ${where}
       ORDER BY at DESC, id DESC LIMIT ${f.page_size} OFFSET ${(f.page - 1) * f.page_size}`,
      p,
    ),
    queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM audit_log ${where}`, p),
    query<{ actor: string }>("SELECT DISTINCT actor FROM audit_log ORDER BY actor LIMIT 500"),
  ]);
  return { rows, total: count?.n ?? 0, actors: actors.map((a) => a.actor) };
}
