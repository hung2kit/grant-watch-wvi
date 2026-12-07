import { requireRole } from "@/lib/auth";
import { ok, parseQuery, route } from "@/lib/api";
import { auditQuery, listAudit } from "@/lib/db/audit";
import { getSettings } from "@/lib/db/settings";

export const GET = route(async (req) => {
  await requireRole("admin");
  const f = parseQuery(req, auditQuery);
  const tz = (await getSettings()).doc.schedule.timezone;
  return ok({ ...(await listAudit(f, tz)), page: f.page, pageSize: f.page_size });
});
