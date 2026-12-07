import { requireRole } from "@/lib/auth";
import { route } from "@/lib/api";
import { exportOpportunities, opportunityQuery, type OpportunityRow } from "@/lib/db/opportunities";
import { orgToday } from "@/lib/db/settings";

const COLUMNS: [string, (r: OpportunityRow) => string | number | null][] = [
  ["Opportunity", (r) => r.opportunity_name],
  ["Donor", (r) => r.donor],
  ["Fit score", (r) => r.fit_score],
  ["Fit reason", (r) => r.fit_reason],
  ["Deadline", (r) => r.deadline_norm],
  ["Deadline as written", (r) => r.deadline],
  ["Grant value", (r) => r.grant_value],
  ["Sector", (r) => r.sector],
  ["Region", (r) => r.region],
  ["Category", (r) => r.category],
  ["Eligibility", (r) => r.eligibility],
  ["Summary", (r) => r.summary],
  ["Link", (r) => r.link],
  ["Found on", (r) => r.page_url],
  ["Website", (r) => r.source_name],
  ["First seen", (r) => r.first_seen],
  ["Reported", (r) => r.notified_at],
  ["Reviewed", (r) => r.reviewed_at],
  ["Dismissed", (r) => r.dismissed_at],
];

/** Quotes a cell and neutralises leading characters that spreadsheets would run as formulas. */
function cell(v: string | number | null): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export const GET = route(async (req) => {
  await requireRole("viewer");
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  delete params.page;
  delete params.page_size;
  const f = opportunityQuery.parse(params);
  const today = await orgToday();
  const rows = await exportOpportunities(f, today);
  const csv = [COLUMNS.map(([h]) => h).join(","), ...rows.map((r) => COLUMNS.map(([, get]) => cell(get(r))).join(","))].join("\r\n");
  return new Response(`\uFEFF${csv}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="grant-watch-opportunities-${today}.csv"`,
      "cache-control": "no-store",
    },
  });
});
