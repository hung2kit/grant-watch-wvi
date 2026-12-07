import { PageHeader } from "@/components/shell/topbar";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/table";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { auditQuery, listAudit } from "@/lib/db/audit";
import { getSettings } from "@/lib/db/settings";
import { AuditTable } from "./audit-table";

export const metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!hasRole(user, "admin")) {
    return (
      <>
        <PageHeader title="Audit log" />
        <Card>
          <EmptyState title="This page is for administrators">
            The audit log shows who changed what. Ask an administrator if you need to see it.
          </EmptyState>
        </Card>
      </>
    );
  }
  const raw = Object.fromEntries(
    Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])),
  );
  const parsed = auditQuery.safeParse(raw);
  const f = parsed.success ? parsed.data : auditQuery.parse({});
  const tz = (await getSettings()).doc.schedule.timezone;
  const result = await listAudit(f, tz);
  return <AuditTable initial={{ ...result, page: f.page, pageSize: f.page_size }} timezone={tz} />;
}
