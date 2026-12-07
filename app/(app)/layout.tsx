import { redirect } from "next/navigation";
import { RunNowButton } from "@/components/shell/run-now-button";
import { Sidebar } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/topbar";
import { UserMenu } from "@/components/shell/user-menu";
import { getCurrentUser, hasRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <div className="flex min-h-screen">
      <Sidebar isAdmin={hasRole(user, "admin")} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar user={<UserMenu user={user} />}>{hasRole(user, "editor") ? <RunNowButton /> : null}</TopBar>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 lg:px-6">{children}</main>
      </div>
    </div>
  );
}
