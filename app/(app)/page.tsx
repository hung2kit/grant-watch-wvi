import { PageHeader } from "@/components/shell/topbar";
import { getDashboardStats } from "@/lib/db/stats";
import { Dashboard } from "./dashboard";

export default async function DashboardPage() {
  const stats = await getDashboardStats();
  return (
    <>
      <PageHeader title="Dashboard" description="What the websites we watch have turned up, and how the last runs went." />
      <Dashboard initial={stats} />
    </>
  );
}
