import nodemailer from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { config } from "../config";
import type { SmtpSettings } from "../smtp/config";
import type { Mailer } from "./types";

export type SmtpTransportConfig = {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  from: string;
  domain?: string;
  security?: SmtpSettings["security"];
  auth?: SmtpSettings["auth"];
};

export function transportOptions(smtp: SmtpTransportConfig): SMTPTransport.Options {
  const security = smtp.security ?? (smtp.port === 465 ? "ssl" : "starttls");
  const secure = security === "ssl" || security === "tls" || smtp.port === 465;
  const requireTLS = security === "starttls";
  const rejectUnauthorized = security !== "noverify";

  const opts: SMTPTransport.Options = {
    host: smtp.host,
    port: smtp.port,
    secure,
    requireTLS: requireTLS && !secure,
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 60_000,
    tls: { rejectUnauthorized },
  };
  if (smtp.domain?.trim()) opts.name = smtp.domain.trim();
  if (smtp.auth !== "none" && smtp.user) {
    opts.auth = { user: smtp.user, pass: smtp.pass ?? "" };
  }
  return opts;
}

export function fromSmtpSettings(doc: SmtpSettings): SmtpTransportConfig {
  return {
    host: doc.host,
    port: doc.port,
    user: doc.auth === "none" ? undefined : doc.username || undefined,
    pass: doc.auth === "none" ? undefined : doc.password || undefined,
    from: doc.from,
    domain: doc.domain || undefined,
    security: doc.security,
    auth: doc.auth,
  };
}

export function fromEnv(): SmtpTransportConfig {
  const env = config.smtp();
  return {
    host: env.host,
    port: env.port,
    user: env.user,
    pass: env.pass,
    from: env.from,
    security: env.port === 465 ? "ssl" : "starttls",
    auth: env.user ? "login" : "none",
  };
}

export function smtpMailer(smtp: SmtpTransportConfig = fromEnv()): Mailer {
  const transport = nodemailer.createTransport(transportOptions(smtp));
  return {
    async send(msg) {
      const info = await transport.sendMail({
        from: smtp.from,
        to: msg.to,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      });
      if (info.rejected?.length && info.rejected.length === msg.to.length) {
        throw new Error(`The mail server rejected every recipient: ${info.rejected.join(", ")}`);
      }
      return { messageId: info.messageId };
    },
  };
}

/** Opens a connection and authenticates; does not send mail. */
export async function verifySmtp(smtp: SmtpTransportConfig): Promise<void> {
  const transport = nodemailer.createTransport(transportOptions(smtp));
  try {
    await transport.verify();
  } finally {
    transport.close();
  }
}
