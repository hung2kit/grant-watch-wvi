import { query, type Queryable } from "./db/client";

export async function writeAudit(
  db: Queryable,
  entry: {
    actor: string;
    entity: string;
    entityId?: string | number | null;
    action: string;
    before?: unknown;
    after?: unknown;
  },
): Promise<void> {
  await query(
    `INSERT INTO audit_log (actor, entity, entity_id, action, before, after)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      entry.actor,
      entry.entity,
      entry.entityId == null ? null : String(entry.entityId),
      entry.action,
      entry.before === undefined ? null : JSON.stringify(entry.before),
      entry.after === undefined ? null : JSON.stringify(entry.after),
    ],
    db,
  );
}
