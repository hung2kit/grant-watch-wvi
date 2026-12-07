import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { ok, parseBody, route } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { query, withTransaction } from "@/lib/db/client";
import { listSources, type SourceRow } from "@/lib/db/sources";

const body = z.object({ active: z.boolean() }).strict();

export const POST = route(async (req) => {
  const user = await requireRole("editor");
  const { active } = await parseBody(req, body);

  const updated = await withTransaction(async (db) => {
    const before = await query<{ id: number; name: string; active: boolean }>(
      "SELECT id, name, active FROM sources WHERE active IS DISTINCT FROM $1 FOR UPDATE",
      [active],
      db,
    );
    if (before.length === 0) return 0;

    await query(
      `UPDATE sources SET active = $1, updated_at = now(), updated_by = $2
       WHERE active IS DISTINCT FROM $1`,
      [active, user.email],
      db,
    );
    await writeAudit(db, {
      actor: user.email,
      entity: "source",
      entityId: "bulk",
      action: active ? "activate_all" : "pause_all",
      before: { count: before.length, ids: before.map((r) => r.id) },
      after: { active, count: before.length },
    });
    return before.length;
  });

  return ok({ updated, active, all: await listSources() } satisfies {
    updated: number;
    active: boolean;
    all: SourceRow[];
  });
});
