import { z } from "zod";
import { HttpError, requireRole } from "@/lib/auth";
import { idParam, ok, parseQuery, route } from "@/lib/api";
import { getRunDetail, listRuns } from "@/lib/db/runs";

const runsQuery = z
  .object({
    id: idParam.optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(10).max(100).default(25),
  })
  .strict();

/** History by page, or one run's detail (config snapshot and triage decisions) with `?id=`. */
export const GET = route(async (req) => {
  await requireRole("viewer");
  const q = parseQuery(req, runsQuery);
  if (q.id !== undefined) {
    const detail = await getRunDetail(q.id);
    if (!detail) throw new HttpError(404, "That run does not exist.");
    return ok(detail);
  }
  return ok({ ...(await listRuns(q.page, q.page_size)), page: q.page, pageSize: q.page_size });
});
