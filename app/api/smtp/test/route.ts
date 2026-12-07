import { z } from "zod";
import { HttpError, requireRole } from "@/lib/auth";
import { ok, parseBody, route } from "@/lib/api";
import { getSmtpSettings } from "@/lib/db/smtpSettings";
import { fromSmtpSettings, verifySmtp } from "@/lib/services/mailer";
import { smtpAuth, smtpSecurity } from "@/lib/smtp/config";

const testBody = z
  .object({
    host: z.string().trim().min(1, "Enter the SMTP host.").max(255),
    port: z.number().int().min(1).max(65535),
    username: z.string().trim().max(320),
    password: z.string().max(500).optional(),
    domain: z.string().trim().max(255),
    auth: smtpAuth,
    security: smtpSecurity,
    from: z.string().trim().min(1, "Enter the send-from address.").max(320),
  })
  .strict();

export const POST = route(async (req) => {
  await requireRole("admin");
  const input = await parseBody(req, testBody);

  let password = input.password ?? "";
  if (!password && input.auth === "login") {
    const stored = await getSmtpSettings();
    password = stored.doc.password;
    if (!password) throw new HttpError(400, "Enter the SMTP password to test the connection.", { password: "Enter the password." });
  }
  if (input.auth === "login" && !input.username.trim()) {
    throw new HttpError(400, "Enter the SMTP username.", { username: "Enter the username." });
  }

  try {
    await verifySmtp(
      fromSmtpSettings({
        host: input.host,
        port: input.port,
        username: input.username,
        password,
        domain: input.domain,
        auth: input.auth,
        security: input.security,
        from: input.from,
      }),
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Connection failed.";
    throw new HttpError(400, `SMTP test failed: ${message}`);
  }

  return ok({ ok: true as const });
});
