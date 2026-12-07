import { z } from "zod";

const int = (min: number, max: number, label: string) =>
  z
    .number({ error: `${label} must be a number.` })
    .int(`${label} must be a whole number.`)
    .min(min, `${label} must be at least ${min}.`)
    .max(max, `${label} must be at most ${max}.`);

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const scheduleSchema = z
  .object({
    every_n_days: int(1, 60, "Frequency"),
    at_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time, for example 09:30."),
    timezone: z.string().refine(isValidTimeZone, "Choose a timezone from the list."),
    enabled: z.boolean(),
  })
  .strict();

export const settingsSchema = z
  .object({
    schedule: scheduleSchema,
    search: z
      .object({
        query: z.string().trim().min(1, "Enter a search query.").max(500),
        results_per_site: int(1, 100, "Results per website"),
      })
      .strict(),
    limits: z
      .object({
        max_pages_per_run: int(1, 500, "Pages per run"),
        run_timeout_minutes: int(10, 720, "Run timeout"),
      })
      .strict(),
    ai: z
      .object({
        model_extract: z.string().trim().min(1, "Enter a model name.").max(100),
        model_rank: z.string().trim().min(1, "Enter a model name.").max(100),
        max_chars_per_page: int(1000, 100_000, "Characters per page"),
      })
      .strict(),
    recheck: z
      .object({
        soon_days: int(1, 365, "Closing-soon interval"),
        open_days: int(1, 365, "Open interval"),
        rolling_days: int(1, 365, "Rolling interval"),
        expired_days: int(1, 365, "Expired interval"),
        barren_days: int(1, 365, "Nothing-found interval"),
        deadline_soon_days: int(1, 365, "Closing-soon window"),
      })
      .strict(),
    scoring: z
      .object({
        min_fit_to_feature: int(0, 100, "Minimum fit"),
        require_evidence: z.boolean(),
      })
      .strict(),
    email: z
      .object({
        subject_prefix: z.string().max(100),
        /** Send a report even when there are no open/unreported opportunities. */
        send_when_empty: z.boolean(),
        /**
         * Include low-fit opportunities (below the feature threshold) in the email.
         * When off, only medium+ fits are emailed; skipped sends also clear page cache
         * so the next run scans those pages again.
         */
        include_low_fit: z.boolean().default(true),
      })
      .strict(),
    org_profile: z.string().max(10_000, "Keep the profile under 10,000 characters."),
  })
  .strict();

export type Settings = z.infer<typeof settingsSchema>;
export type ScheduleSettings = z.infer<typeof scheduleSchema>;

export const settingsPut = z.object({ doc: settingsSchema, version: z.number().int().positive() }).strict();

export interface SettingsRecord {
  doc: Settings;
  version: number;
  updated_at: string | null;
  updated_by: string | null;
}
