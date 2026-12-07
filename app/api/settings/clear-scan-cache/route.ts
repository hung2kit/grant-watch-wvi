import { requireRole } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db/client";
import { resetAllScanCache } from "@/lib/db/pipelineRepo";

/** Admin-only: reset page scan cache so the next run re-reads everything. */
export const POST = route(async () => {
  const user = await requireRole("admin");
  const cleared = await withTransaction(async (db) => {
    const n = await resetAllScanCache(db);
    await writeAudit(db, {
      actor: user.email,
      entity: "settings",
      entityId: "scan_cache",
      action: "clear_scan_cache",
      after: { pages_cleared: n },
    });
    return n;
  });
  return ok({ cleared });
});
