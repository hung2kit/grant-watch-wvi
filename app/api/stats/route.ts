import { requireRole } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { getDashboardStats } from "@/lib/db/stats";

export const GET = route(async () => {
  await requireRole("viewer");
  return ok(await getDashboardStats());
});
