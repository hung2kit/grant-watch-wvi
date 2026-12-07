import { PageHeader } from "@/components/shell/topbar";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/table";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { listUsers } from "@/lib/db/users";
import { UsersTable } from "./users-table";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const user = await getCurrentUser();
  if (!hasRole(user, "admin")) {
    return (
      <>
        <PageHeader title="Users" />
        <Card>
          <EmptyState title="This page is for administrators">
            Only administrators can see who has signed in and change roles.
          </EmptyState>
        </Card>
      </>
    );
  }
  const users = await listUsers();
  return <UsersTable initial={users} currentUserId={user!.id} />;
}
