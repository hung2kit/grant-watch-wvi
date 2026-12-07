import { PageHeader } from "@/components/shell/topbar";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/table";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { getSmtpSettings } from "@/lib/db/smtpSettings";
import { toPublic } from "@/lib/smtp/config";
import { SmtpForm } from "./smtp-form";

export const metadata = { title: "Email SMTP" };

export default async function EmailSmtpPage() {
  const user = await getCurrentUser();
  if (!hasRole(user, "admin")) {
    return (
      <>
        <PageHeader title="Email SMTP" />
        <Card>
          <EmptyState title="This page is for administrators">
            Only administrators can change the mail server used to send funding reports.
          </EmptyState>
        </Card>
      </>
    );
  }
  return <SmtpForm initial={toPublic(await getSmtpSettings())} />;
}
