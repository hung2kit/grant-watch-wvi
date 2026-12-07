/**
 * Worker-only configuration. Secrets are read lazily, when the stage that needs them runs, so a missing
 * key fails that run with a readable message on /runs instead of crash-looping the worker.
 */
export class ConfigError extends Error {}

function required(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new ConfigError(`${name} is not set. Add it to the worker's environment (.env) and restart the worker.`);
  return v;
}

export const config = {
  openaiApiKey: () => required("OPENAI_API_KEY"),
  serperApiKey: () => required("SERPER_API_KEY"),
  smtp: () => ({
    host: required("SMTP_HOST"),
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER?.trim() || undefined,
    pass: process.env.SMTP_PASS || undefined,
    from: required("SMTP_FROM"),
  }),
  appBaseUrl: () => (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, ""),
};
