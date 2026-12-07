import { z } from "zod";
import { DEFAULT_HTML_BODY } from "./defaultHtml";

const hex = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #ff6b00.");

const text = (max: number, label: string) =>
  z.string().trim().min(1, `Enter ${label}.`).max(max, `Keep ${label} under ${max} characters.`);

/** Copy, colours and HTML shell for the funding report email. Admins edit this in the console. */
export const emailTemplateSchema = z
  .object({
    org_eyebrow: text(120, "the organisation line"),
    report_title: text(120, "the report title"),
    report_subtitle: text(240, "the subtitle"),
    overview_heading: text(80, "the overview heading"),
    stat_sites_label: text(80, "the websites label"),
    stat_opps_label: text(80, "the opportunities label"),
    summary_heading: text(80, "the summary heading"),
    top_heading: text(120, "the top opportunities heading"),
    by_source_heading: text(120, "the by-source heading"),
    notes_heading: text(80, "the notes heading"),
    why_label: text(80, "the relevance label"),
    button_label: text(80, "the button label"),
    col_source: text(60, "the source column"),
    col_opportunities: text(60, "the opportunities column"),
    col_total: text(40, "the total column"),
    col_relevance: text(40, "the relevance column"),
    empty_source: text(120, "the empty-source message"),
    empty_notes: text(120, "the empty-notes message"),
    footer_org: text(120, "the footer organisation name"),
    footer_disclaimer: text(500, "the footer disclaimer"),
    monitoring_label: text(60, "the monitoring label"),
    /** Placeholders: {prefix} {count} {date} */
    subject_template: text(200, "the subject line").refine(
      (s) => s.includes("{count}") && s.includes("{date}"),
      "Include {count} and {date} in the subject line.",
    ),
    brand_color: hex,
    ink_color: hex,
    /** Full HTML document. Use {{placeholders}} for dynamic parts — see Email template page. */
    html_body: z
      .string()
      .min(200, "Paste the email HTML (or restore the default).")
      .max(200_000, "Keep the HTML under 200,000 characters.")
      .refine((s) => s.includes("{{top_block}}") && s.includes("{{source_rows}}"), {
        message: "Keep {{top_block}} and {{source_rows}} in the HTML so opportunities still appear.",
      }),
  })
  .strict();

export type EmailTemplate = z.infer<typeof emailTemplateSchema>;

export const DEFAULT_EMAIL_TEMPLATE: EmailTemplate = {
  org_eyebrow: "WORLD VISION INTERNATIONAL IN VIETNAM",
  report_title: "Grant Opportunities Report",
  report_subtitle: "Automated monitoring and analysis of new funding opportunities",
  overview_heading: "Overview",
  stat_sites_label: "Websites Scanned",
  stat_opps_label: "Funding Opportunities Identified",
  summary_heading: "EXECUTIVE SUMMARY",
  top_heading: "Top 5 Funding Opportunities for WVIV",
  by_source_heading: "Results by Source",
  notes_heading: "Notes",
  why_label: "Why this is relevant:",
  button_label: "View Funding Opportunity →",
  col_source: "Funding Source",
  col_opportunities: "Grant Opportunities",
  col_total: "Total",
  col_relevance: "Relevance",
  empty_source: "No opportunities found",
  empty_notes: "No additional notes.",
  footer_org: "World Vision International in Vietnam",
  footer_disclaimer:
    "AI-generated findings should be verified against official funding sources before any application or funding decision is made.",
  monitoring_label: "Monitoring Cycle",
  subject_template: "{prefix} {count} new funding opportunities for WVIV — {date}",
  brand_color: "#ff6b00",
  ink_color: "#1f2937",
  html_body: DEFAULT_HTML_BODY,
};

export const emailTemplatePut = z
  .object({ doc: emailTemplateSchema, version: z.number().int().positive() })
  .strict();

export interface EmailTemplateRecord {
  doc: EmailTemplate;
  version: number;
  updated_at: string | null;
  updated_by: string | null;
}

/** Fills {{name}} placeholders. Values are inserted as-is (already escaped where needed). */
export function fillHtml(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_, key: string) => vars[key] ?? "");
}
