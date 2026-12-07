import { HttpError, requireRole } from "@/lib/auth";
import { ok, parseBody, route } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { queryOne, withTransaction } from "@/lib/db/client";
import { listRecipients, type RecipientRow } from "@/lib/db/sources";
import { recipientCreate } from "@/lib/schemas";

export const GET = route(async () => {
  await requireRole("viewer");
  return ok(await listRecipients());
});

export const POST = route(async (req) => {
  const user = await requireRole("editor");
  const input = await parseBody(req, recipientCreate);
  const row = await withTransaction(async (db) => {
    const dupe = await queryOne("SELECT 1 FROM recipients WHERE email = $1", [input.email], db);
    if (dupe) throw new HttpError(409, "This address is already a recipient.", { email: "Already on the list." });
    const created = (await queryOne<RecipientRow>(
      `INSERT INTO recipients (email, name, active, created_by) VALUES ($1, $2, $3, $4)
       RETURNING id, email, name, active, created_at, created_by`,
      [input.email, input.name || null, input.active ?? true, user.email],
      db,
    ))!;
    await writeAudit(db, { actor: user.email, entity: "recipient", entityId: created.id, action: "create", after: created });
    return created;
  });
  return ok(row, { status: 201 });
});
