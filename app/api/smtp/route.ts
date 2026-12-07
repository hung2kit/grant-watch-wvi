import { formatDistanceStrict } from "date-fns";
import { HttpError, requireRole } from "@/lib/auth";
import { fail, ok, parseBody, route } from "@/lib/api";
import { getSmtpSettings, saveSmtpSettings, SmtpSettingsConflictError } from "@/lib/db/smtpSettings";
import { smtpSettingsPut, toPublic } from "@/lib/smtp/config";

export const GET = route(async () => {
  await requireRole("admin");
  return ok(toPublic(await getSmtpSettings()));
});

export const PUT = route(async (req) => {
  const user = await requireRole("admin");
  const input = await parseBody(req, smtpSettingsPut);
  const password = input.doc.password ?? "";
  const keepPassword = password.length === 0;
  const doc = {
    host: input.doc.host,
    port: input.doc.port,
    username: input.doc.username,
    password,
    domain: input.doc.domain,
    auth: input.doc.auth,
    security: input.doc.security,
    from: input.doc.from,
  };

  if (!doc.host.trim()) throw new HttpError(400, "Enter the SMTP host.", { host: "Enter the SMTP host." });
  if (!doc.from.trim()) {
    throw new HttpError(400, "Enter the send-from address.", { from: "Enter the send-from address." });
  }
  if (doc.auth === "login" && !doc.username.trim()) {
    throw new HttpError(400, "Enter the SMTP username.", { username: "Enter the SMTP username." });
  }
  if (doc.auth === "login" && keepPassword) {
    const current = await getSmtpSettings();
    if (!current.doc.password) {
      throw new HttpError(400, "Enter the SMTP password.", { password: "Enter the SMTP password." });
    }
  }

  try {
    const saved = await saveSmtpSettings(doc, input.version, user.email, keepPassword);
    return ok(toPublic(saved));
  } catch (err) {
    if (err instanceof SmtpSettingsConflictError) {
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
