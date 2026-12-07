import { getCurrentUser, hasRole } from "@/lib/auth";
import { listDonors, listOpportunities, opportunityQuery } from "@/lib/db/opportunities";
import { orgToday } from "@/lib/db/settings";
import { OpportunitiesTable } from "./opportunities-table";

export const metadata = { title: "Opportunities" };

export default async function OpportunitiesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = Object.fromEntries(
    Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])),
  );
  const parsed = opportunityQuery.safeParse(raw);
  const filters = parsed.success ? parsed.data : opportunityQuery.parse({});
  const [user, today, donors] = await Promise.all([getCurrentUser(), orgToday(), listDonors()]);
  const result = await listOpportunities(filters, today);
  return (
    <OpportunitiesTable
      initial={{ ...result, donors, today }}
      canEdit={hasRole(user, "editor")}
      invalidFilters={!parsed.success}
    />
  );
}
