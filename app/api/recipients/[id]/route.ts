import type { PoolClient } from "pg";
import { HttpError, requireRole } from "@/lib/auth";
import { idParam, ok, parseBody, route } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { query, queryOne, withTransaction } from "@/lib/db/client";
import type { RecipientRow } from "@/lib/db/sources";
import { recipientUpdate } from "@/lib/schemas";

type Ctx = { params: Promise<{ id: string }> };

const LAST_ACTIVE =
  "At least one recipient must stay active, otherwise reports have nowhere to go. Add or activate another recipient first.";

/** Locks every recipient row so two concurrent edits cannot both deactivate "the other" last recipient. */
async function lockAndLoad(db: PoolClient, id: number) {
  const rows = await query<RecipientRow>(
    "SELECT id, email, name, active, created_at, created_by FROM recipients ORDER BY id FOR UPDATE",
    [],
    db,
  );
  const before = rows.find((r) => r.id === id);
  if (!before) throw new HttpError(404, "That recipient no longer exists. Refresh the page.");
  const otherActive = rows.filter((r) => r.active && r.id !== id).length;
  return { before, otherActive };
}

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await requireRole("editor");
  const id = idParam.parse((await params).id);
  const input = await parseBody(req, recipientUpdate);

  const row = await withTransaction(async (db) => {
    const { before, otherActive } = await lockAndLoad(db, id);
    const nextActive = input.active ?? before.active;
    if (before.active && !nextActive && otherActive === 0) throw new HttpError(409, LAST_ACTIVE);

    const email = input.email ?? before.email;
    if (email !== before.email) {
      const dupe = await queryOne("SELECT 1 FROM recipients WHERE email = $1 AND id <> $2", [email, id], db);
      if (dupe) throw new HttpError(409, "This address is already a recipient.", { email: "Already on the list." });
    }
    const after = (await queryOne<RecipientRow>(
      `UPDATE recipients SET email = $2, name = $3, active = $4 WHERE id = $1
       RETURNING id, email, name, active, created_at, created_by`,
      [id, email, input.name !== undefined ? input.name || null : before.name, nextActive],
      db,
    ))!;
    await writeAudit(db, { actor: user.email, entity: "recipient", entityId: id, action: "update", before, after });
    return after;
  });
  return ok(row);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireRole("editor");
  const id = idParam.parse((await params).id);
  await withTransaction(async (db) => {
    const { before, otherActive } = await lockAndLoad(db, id);
    if (before.active && otherActive === 0) throw new HttpError(409, LAST_ACTIVE);
    await queryOne("DELETE FROM recipients WHERE id = $1", [id], db);
    await writeAudit(db, { actor: user.email, entity: "recipient", entityId: id, action: "delete", before });
  });
  return ok({ id });
});
