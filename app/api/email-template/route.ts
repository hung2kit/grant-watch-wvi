import { formatDistanceStrict } from "date-fns";
import { HttpError, requireRole } from "@/lib/auth";
import { fail, ok, parseBody, route } from "@/lib/api";
import { EmailTemplateConflictError, getEmailTemplate, saveEmailTemplate } from "@/lib/db/emailTemplate";
import { emailTemplatePut } from "@/lib/email/template";
import { renderReport, sampleReportData } from "@/lib/email/report";
import { getSettings } from "@/lib/db/settings";

export const GET = route(async () => {
  await requireRole("admin");
  const [tpl, settings] = await Promise.all([getEmailTemplate(), getSettings()]);
  const preview = renderReport(
    sampleReportData({
      subjectPrefix: settings.doc.email.subject_prefix,
      monitoringCycle: `Every ${settings.doc.schedule.every_n_days} day${settings.doc.schedule.every_n_days === 1 ? "" : "s"}`,
    }),
    tpl.doc,
  );
  return ok({ ...tpl, preview });
});

export const PUT = route(async (req) => {
  const user = await requireRole("admin");
  const input = await parseBody(req, emailTemplatePut);
  try {
    const saved = await saveEmailTemplate(input.doc, input.version, user.email);
    const settings = await getSettings();
    const preview = renderReport(
      sampleReportData({
        subjectPrefix: settings.doc.email.subject_prefix,
        monitoringCycle: `Every ${settings.doc.schedule.every_n_days} day${settings.doc.schedule.every_n_days === 1 ? "" : "s"}`,
      }),
      saved.doc,
    );
    return ok({ ...saved, preview });
  } catch (err) {
    if (err instanceof EmailTemplateConflictError) {
      const ago = err.current.updated_at
        ? formatDistanceStrict(new Date(err.current.updated_at), new Date(), { addSuffix: true })
        : "recently";
      const who = err.current.updated_by ?? "someone else";
      return fail(409, `${who} saved changes ${ago}, after you opened this page. Reload to see their version, then try again.`, {
        version: String(err.current.version),
      });
    }
    throw err instanceof HttpError ? err : err;
  }
});
