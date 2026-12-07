import { PageHeader } from "@/components/shell/topbar";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/table";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { getEmailTemplate } from "@/lib/db/emailTemplate";
import { getSettings } from "@/lib/db/settings";
import { renderReport, sampleReportData } from "@/lib/email/report";
import { EmailTemplateForm } from "./email-template-form";

export const metadata = { title: "Email template" };

export default async function EmailTemplatePage() {
  const user = await getCurrentUser();
  if (!hasRole(user, "admin")) {
    return (
      <>
        <PageHeader title="Email template" />
        <Card>
          <EmptyState title="This page is for administrators">
            Only administrators can change the wording and colours of the funding report email.
          </EmptyState>
        </Card>
      </>
    );
  }
  const [tpl, settings] = await Promise.all([getEmailTemplate(), getSettings()]);
  const preview = renderReport(
    sampleReportData({
      subjectPrefix: settings.doc.email.subject_prefix,
      monitoringCycle: `Every ${settings.doc.schedule.every_n_days} day${settings.doc.schedule.every_n_days === 1 ? "" : "s"}`,
    }),
    tpl.doc,
  );
  return <EmailTemplateForm initial={{ ...tpl, preview }} subjectPrefix={settings.doc.email.subject_prefix} />;
}
