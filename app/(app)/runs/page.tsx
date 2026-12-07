import { getCurrentUser, hasRole } from "@/lib/auth";
import { listRuns } from "@/lib/db/runs";
import { RunsTable } from "./runs-table";

export const metadata = { title: "Runs" };

const PAGE_SIZE = 25;

export default async function RunsPage({ searchParams }: { searchParams: Promise<{ page?: string; id?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const [user, result] = await Promise.all([getCurrentUser(), listRuns(page, PAGE_SIZE)]);
  return <RunsTable initial={{ ...result, page, pageSize: PAGE_SIZE }} canCancel={hasRole(user, "editor")} />;
}
