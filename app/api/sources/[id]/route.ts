import { HttpError, requireRole } from "@/lib/auth";
import { idParam, ok, parseBody, route } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { queryOne, withTransaction } from "@/lib/db/client";
import { SOURCE_COLUMNS, type SourceRow } from "@/lib/db/sources";
import { normaliseUrl, sourceDomain, sourceUpdate } from "@/lib/schemas";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await requireRole("editor");
  const id = idParam.parse((await params).id);
  const input = await parseBody(req, sourceUpdate);

  const row = await withTransaction(async (db) => {
    const before = await queryOne<SourceRow>(
      `SELECT ${SOURCE_COLUMNS} FROM sources s WHERE s.id = $1 FOR UPDATE`,
      [id],
      db,
    );
    if (!before) throw new HttpError(404, "That website no longer exists. Refresh the page.");

    const url = input.url !== undefined ? normaliseUrl(input.url) : before.url;
    if (url !== before.url) {
      const dupe = await queryOne<{ name: string }>(
        "SELECT name FROM sources WHERE url = $1 AND id <> $2",
        [url, id],
        db,
      );
      if (dupe) throw new HttpError(409, "This website is already on the list.", { url: `Already watched as “${dupe.name}”.` });
    }

    await queryOne(
      `UPDATE sources SET name = $2, url = $3, domain = $4, note = $5, active = $6,
              updated_at = now(), updated_by = $7
       WHERE id = $1`,
      [
        id,
        input.name ?? before.name,
        url,
        sourceDomain(url),
        input.note !== undefined ? input.note || null : before.note,
        input.active ?? before.active,
        user.email,
      ],
      db,
    );
    const after = (await queryOne<SourceRow>(`SELECT ${SOURCE_COLUMNS} FROM sources s WHERE s.id = $1`, [id], db))!;
    await writeAudit(db, { actor: user.email, entity: "source", entityId: id, action: "update", before, after });
    return after;
  });
  return ok(row);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireRole("editor");
  const id = idParam.parse((await params).id);
  await withTransaction(async (db) => {
    const before = await queryOne<SourceRow>(
      `SELECT ${SOURCE_COLUMNS} FROM sources s WHERE s.id = $1 FOR UPDATE`,
      [id],
      db,
    );
    if (!before) throw new HttpError(404, "That website no longer exists. Refresh the page.");
    await queryOne("DELETE FROM sources WHERE id = $1", [id], db);
    await writeAudit(db, { actor: user.email, entity: "source", entityId: id, action: "delete", before });
  });
  return ok({ id });
});
