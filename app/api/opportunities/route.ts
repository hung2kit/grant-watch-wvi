import { requireRole } from "@/lib/auth";
import { ok, parseQuery, route } from "@/lib/api";
import { listDonors, listOpportunities, opportunityQuery } from "@/lib/db/opportunities";
import { orgToday } from "@/lib/db/settings";

export const GET = route(async (req) => {
  await requireRole("viewer");
  const f = parseQuery(req, opportunityQuery);
  const today = await orgToday();
  const [result, donors] = await Promise.all([listOpportunities(f, today), listDonors()]);
  return ok({ ...result, donors, today });
});
