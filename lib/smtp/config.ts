import { z } from "zod";

export const smtpSecurity = z.enum(["starttls", "tls", "ssl", "noverify"]);
export const smtpAuth = z.enum(["login", "none"]);

export const smtpSettingsSchema = z
  .object({
    host: z.string().trim().max(255),
    port: z.number().int().min(1).max(65535),
    username: z.string().trim().max(320),
    password: z.string().max(500),
    domain: z.string().trim().max(255),
    auth: smtpAuth,
    security: smtpSecurity,
    from: z.string().trim().max(320),
  })
  .strict();

export type SmtpSettings = z.infer<typeof smtpSettingsSchema>;

export const DEFAULT_SMTP_SETTINGS: SmtpSettings = {
  host: "",
  port: 587,
  username: "",
  password: "",
  domain: "",
  auth: "login",
  security: "starttls",
  from: "",
};

/** Body for saving; empty password keeps the stored one. */
export const smtpSettingsPut = z
  .object({
    doc: smtpSettingsSchema.extend({ password: z.string().max(500).optional() }).strict(),
    version: z.number().int().positive(),
  })
  .strict();

export interface SmtpSettingsPublic {
  doc: Omit<SmtpSettings, "password"> & { password_set: boolean };
  version: number;
  updated_at: string | null;
  updated_by: string | null;
}

export interface SmtpSettingsRecord {
  doc: SmtpSettings;
  version: number;
  updated_at: string | null;
  updated_by: string | null;
}

export function toPublic(rec: SmtpSettingsRecord): SmtpSettingsPublic {
  const { password, ...rest } = rec.doc;
  return {
    doc: { ...rest, password_set: Boolean(password) },
    version: rec.version,
    updated_at: rec.updated_at,
    updated_by: rec.updated_by,
  };
}

export function smtpConfigured(doc: SmtpSettings): boolean {
  return Boolean(doc.host.trim() && doc.from.trim() && (doc.auth === "none" || doc.username.trim()));
}
