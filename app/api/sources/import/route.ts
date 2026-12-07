import { z } from "zod";
import { HttpError, requireRole } from "@/lib/auth";
import { ok, parseBody, route } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { queryOne, withTransaction } from "@/lib/db/client";
import { listSources, SOURCE_COLUMNS, type SourceRow } from "@/lib/db/sources";
import { nameFromUrl } from "@/lib/csv";
import { httpsUrl, normaliseUrl, sourceDomain } from "@/lib/schemas";

const importBody = z
  .object({
    rows: z
      .array(
        z
          .object({
            name: z.string().trim().max(200).optional(),
            url: httpsUrl,
          })
          .strict(),
      )
      .min(1, "Add at least one row.")
      .max(500, "Import at most 500 websites at a time."),
  })
  .strict();

export const POST = route(async (req) => {
  const user = await requireRole("editor");
  const input = await parseBody(req, importBody);

  const created: SourceRow[] = [];
  const skipped: { name: string; url: string; reason: string }[] = [];

  await withTransaction(async (db) => {
    for (const row of input.rows) {
      const url = normaliseUrl(row.url);
      const name = (row.name?.trim() || nameFromUrl(url) || sourceDomain(url)).slice(0, 200);
      const dupe = await queryOne<{ name: string }>("SELECT name FROM sources WHERE url = $1", [url], db);
      if (dupe) {
        skipped.push({ name, url, reason: `Already watched as “${dupe.name}”.` });
        continue;
      }
      const inserted = await queryOne<{ id: number }>(
        `INSERT INTO sources (name, url, domain, note, active, created_by, updated_by)
         VALUES ($1, $2, $3, NULL, true, $4, $4) RETURNING id`,
        [name, url, sourceDomain(url), user.email],
        db,
      );
      const createdRow = (await queryOne<SourceRow>(
        `SELECT ${SOURCE_COLUMNS} FROM sources s WHERE s.id = $1`,
        [inserted!.id],
        db,
      ))!;
      await writeAudit(db, {
        actor: user.email,
        entity: "source",
        entityId: createdRow.id,
        action: "create",
        after: createdRow,
      });
      created.push(createdRow);
    }
  });

  if (created.length === 0 && skipped.length > 0) {
    throw new HttpError(409, "Every row was already on the list.", {
      skipped: String(skipped.length),
    });
  }

  return ok({ created, skipped, all: await listSources() }, { status: 201 });
});
