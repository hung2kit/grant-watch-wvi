import { getCurrentUser, hasRole } from "@/lib/auth";
import { listSources } from "@/lib/db/sources";
import { SourcesTable } from "./sources-table";

export const metadata = { title: "Websites we watch" };

export default async function SourcesPage() {
  const [user, sources] = await Promise.all([getCurrentUser(), listSources()]);
  return <SourcesTable initial={sources} canEdit={hasRole(user, "editor")} />;
}
