import { getCurrentUser, hasRole } from "@/lib/auth";
import { listRecipients } from "@/lib/db/sources";
import { RecipientsTable } from "./recipients-table";

export const metadata = { title: "Recipients" };

export default async function RecipientsPage() {
  const [user, recipients] = await Promise.all([getCurrentUser(), listRecipients()]);
  return <RecipientsTable initial={recipients} canEdit={hasRole(user, "editor")} />;
}
