import { HttpError, requireRole } from "@/lib/auth";
import { ok, parseBody, route } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { queryOne, withTransaction } from "@/lib/db/client";
import { listSources, SOURCE_COLUMNS, type SourceRow } from "@/lib/db/sources";
import { normaliseUrl, sourceCreate, sourceDomain } from "@/lib/schemas";

export const GET = route(async () => {
  await requireRole("viewer");
  return ok(await listSources());
});

export const POST = route(async (req) => {
  const user = await requireRole("editor");
  const input = await parseBody(req, sourceCreate);
  const url = normaliseUrl(input.url);

  const row = await withTransaction(async (db) => {
    const dupe = await queryOne<{ name: string }>("SELECT name FROM sources WHERE url = $1", [url], db);
    if (dupe) {
      throw new HttpError(409, "This website is already on the list.", {
        url: `Already watched as “${dupe.name}”.`,
      });
    }
    const inserted = await queryOne<{ id: number }>(
      `INSERT INTO sources (name, url, domain, note, active, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id`,
      [input.name, url, sourceDomain(url), input.note || null, input.active ?? true, user.email],
      db,
    );
    const created = (await queryOne<SourceRow>(
      `SELECT ${SOURCE_COLUMNS} FROM sources s WHERE s.id = $1`,
      [inserted!.id],
      db,
    ))!;
    await writeAudit(db, { actor: user.email, entity: "source", entityId: created.id, action: "create", after: created });
    return created;
  });
  return ok(row, { status: 201 });
});
