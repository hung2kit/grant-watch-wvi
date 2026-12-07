/**
 * The report email. Layout follows the World Vision funding report template;
 * wording and colours come from `EmailTemplate` (editable by admins).
 */

import type { FitLevel } from "../domain/ranking";
import { DEFAULT_EMAIL_TEMPLATE, fillHtml, type EmailTemplate } from "./template";

export type { FitLevel };

export interface ReportItem {
  link: string;
  opportunityName: string;
  donor: string | null;
  category: string | null;
  sector: string | null;
  region: string | null;
  deadline: string | null;
  deadlineNorm: string | null;
  daysLeft: number | null;
  grantValue: string | null;
  eligibility: string | null;
  summary: string | null;
  fitScore: number;
  fitLevel: FitLevel;
  fitReason: string | null;
  headline: string | null;
  actionNote: string | null;
  isNew: boolean;
  /** Website we watch that produced this opportunity, when known. */
  sourceName: string | null;
  sourceUrl: string | null;
}

export interface ReportSourceGroup {
  label: string;
  siteUrl: string;
  items: ReportItem[];
}

export interface ReportData {
  runId: number;
  reportDate: string;
  /** Shown next to the monitoring label, e.g. "Every 2 days". */
  monitoringCycle: string;
  subjectPrefix: string;
  consoleUrl: string;
  executiveSummary: string;
  minFitToFeature: number;
  featured: ReportItem[];
  others: ReportItem[];
  /** All items grouped by source for the "Results by Source" table. */
  bySource: ReportSourceGroup[];
  stats: { sitesScanned: number; pagesAnalyzed: number; newOpportunities: number };
  notes?: string[];
}

const FIT: Record<FitLevel, { label: string; bg: string; fg: string }> = {
  high: { label: "High", bg: "#e6f4ea", fg: "#1e7e34" },
  medium: { label: "Medium", bg: "#fff4e0", fg: "#b8860b" },
  low: { label: "Low", bg: "#f1f2f4", fg: "#6b7280" },
};

function esc(s: string | null | undefined): string {
  return (s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function na(s: string | null | undefined): string {
  const v = (s ?? "").trim();
  return v || "N/A";
}

function trunc(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1).trim()}…` : s;
}

function safeHref(url: string): string {
  return /^https?:\/\//i.test(url) ? esc(url) : "#";
}

/** Soft callout background. Keeps 6-digit hex for broad email-client support. */
function softBrand(_brand: string): string {
  return "#fdf4ef";
}

export function reportSubject(data: ReportData, tpl: EmailTemplate = DEFAULT_EMAIL_TEMPLATE): string {
  const count = data.featured.length + data.others.length;
  const prefix = data.subjectPrefix.trim();
  return tpl.subject_template
    .replaceAll("{prefix}", prefix)
    .replaceAll("{count}", String(count))
    .replaceAll("{date}", data.reportDate)
    .replace(/\s+/g, " ")
    .trim();
}

function topCard(item: ReportItem, index: number, tpl: EmailTemplate, brand: string, ink: string): string {
  const fit = FIT[item.fitLevel];
  return `
  <tr><td style="padding:0 0 12px 0;">
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e8ef;border-radius:8px;background:#fff;">
      <tr><td class="px" style="padding:16px 18px;">
        <table width="100%" cellpadding="0" cellspacing="0"><tr>
          <td width="28" valign="top" style="padding-right:10px;">
            <div style="width:24px;height:24px;line-height:24px;text-align:center;background:${brand};color:#fff;border-radius:50%;font-size:12px;font-weight:bold;">${index + 1}</div>
          </td>
          <td valign="top">
            <div style="font-size:15px;font-weight:bold;color:${ink};line-height:1.35;">${esc(item.headline || item.opportunityName)}</div>
            <div style="font-size:12px;color:#6b7280;margin-top:4px;">${esc(na(item.donor))}</div>
          </td>
        </tr></table>

        <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;">
          <tr>
            <td class="meta" width="34%" valign="top" style="padding-right:10px;">
              <div style="font-size:11px;font-weight:bold;color:${ink};">Grant Amount</div>
              <div style="font-size:12px;color:#4b5563;margin-top:2px;">${esc(na(item.grantValue))}</div>
            </td>
            <td class="meta" width="40%" valign="top" style="padding-right:10px;">
              <div style="font-size:11px;font-weight:bold;color:${ink};">Deadline</div>
              <div style="font-size:12px;color:#4b5563;margin-top:2px;">${esc(na(item.deadline))}</div>
            </td>
            <td class="meta" width="26%" valign="top">
              <div style="font-size:11px;font-weight:bold;color:${ink};">Relevance</div>
              <div style="margin-top:4px;"><span style="display:inline-block;padding:3px 10px;border-radius:11px;font-size:11px;background:${fit.bg};color:${fit.fg};">${fit.label}</span></div>
            </td>
          </tr>
        </table>

        <div style="margin-top:12px;border-left:3px solid ${brand};background:${softBrand(brand)};padding:10px 12px;font-size:12px;color:#4b5563;line-height:1.5;">
          <b style="color:${ink};">${esc(tpl.why_label)}</b> ${esc(item.fitReason || item.summary || "—")}
        </div>

        <div style="margin-top:12px;">
          <a href="${safeHref(item.link)}" style="display:inline-block;background:${brand};color:#fff;text-decoration:none;padding:10px 18px;border-radius:5px;font-size:12px;font-weight:bold;">${esc(tpl.button_label)}</a>
        </div>
      </td></tr>
    </table>
  </td></tr>`;
}

function sourceRow(g: ReportSourceGroup, index: number, tpl: EmailTemplate, brand: string, ink: string): string {
  const max = Math.max(0, ...g.items.map((i) => i.fitScore));
  const level: FitLevel = max >= 75 ? "high" : max >= 55 ? "medium" : "low";
  const fit = FIT[level];
  const list = g.items.length
    ? g.items
        .map((o) => {
          const ri = FIT[o.fitLevel];
          return `
        <div style="padding:6px 0;border-bottom:1px solid #f1f2f4;">
          <a href="${safeHref(o.link)}" style="color:${brand};text-decoration:none;font-weight:bold;font-size:12px;">${esc(trunc(na(o.opportunityName), 90))}</a>
          <div style="font-size:11px;color:#6b7280;margin-top:3px;">
            <span style="display:inline-block;padding:1px 7px;border-radius:9px;font-size:10px;background:${ri.bg};color:${ri.fg};">${ri.label}</span>
            &nbsp;Deadline: ${esc(na(o.deadline))}
          </div>
        </div>`;
        })
        .join("")
    : `<span style="font-size:12px;color:#9ca3af;">${esc(tpl.empty_source)}</span>`;

  return `
  <tr>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;font-size:12px;color:#4b5563;text-align:center;" valign="top">${index + 1}</td>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;font-size:12px;" valign="top">
      <a href="${safeHref(g.siteUrl)}" style="color:${ink};text-decoration:none;font-weight:bold;">${esc(g.label)}</a>
    </td>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;" valign="top">${list}</td>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;font-size:12px;color:#4b5563;text-align:center;" valign="top">${g.items.length}</td>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;text-align:center;" valign="top">
      <span style="display:inline-block;padding:3px 10px;border-radius:11px;font-size:11px;background:${fit.bg};color:${fit.fg};">${fit.label}</span>
    </td>
  </tr>`;
}

/** Groups report items by the website we watch (falls back to donor). */
export function groupBySource(items: ReportItem[]): ReportSourceGroup[] {
  const groups = new Map<string, ReportSourceGroup>();
  for (const item of items) {
    const key = (item.sourceUrl || item.sourceName || item.donor || item.link).toLowerCase();
    const label = item.sourceName || item.donor || "Unknown source";
    const siteUrl = item.sourceUrl || item.link;
    if (!groups.has(key)) groups.set(key, { label, siteUrl, items: [] });
    groups.get(key)!.items.push(item);
  }
  return [...groups.values()].sort((a, b) => {
    const ma = Math.max(0, ...a.items.map((i) => i.fitScore));
    const mb = Math.max(0, ...b.items.map((i) => i.fitScore));
    return mb - ma || a.label.localeCompare(b.label);
  });
}

export function sampleReportData(overrides?: Partial<ReportData>): ReportData {
  const item = (n: number, score: number, over: Partial<ReportItem> = {}): ReportItem => ({
    link: `https://example.org/grants/call-${n}`,
    opportunityName: `Sample opportunity ${n}`,
    donor: n % 2 ? "Demo Foundation" : "Example Trust",
    category: "Call for proposals",
    sector: "Education",
    region: "Viet Nam",
    deadline: "15 Mar 2027",
    deadlineNorm: "2027-03-15",
    daysLeft: 100,
    grantValue: `USD ${n * 50_000}`,
    eligibility: "Registered NGOs",
    summary: "A sample summary for the preview.",
    fitScore: score,
    fitLevel: score >= 75 ? "high" : score >= 55 ? "medium" : "low",
    fitReason: "Matches the organisation profile on sector and geography.",
    headline: `Headline for sample opportunity ${n}`,
    actionNote: "Review eligibility and prepare a concept note.",
    isNew: true,
    sourceName: n % 2 ? "Demo Foundation" : "Example Trust",
    sourceUrl: n % 2 ? "https://demo.example/grants" : "https://example.org/funding",
    ...over,
  });
  const featured = [item(1, 92), item(2, 84), item(3, 78)];
  const others = [item(4, 60), item(5, 40, { deadline: "Rolling", deadlineNorm: null, daysLeft: null })];
  const all = [...featured, ...others];
  return {
    runId: 0,
    reportDate: "04 Dec 2026",
    monitoringCycle: "Every 2 days",
    subjectPrefix: "[Funding Alert]",
    consoleUrl: "http://localhost:3000",
    executiveSummary: "Three strong matches this cycle, focused on education and child protection in Viet Nam.",
    minFitToFeature: 55,
    featured,
    others,
    bySource: groupBySource(all),
    stats: { sitesScanned: 3, pagesAnalyzed: 8, newOpportunities: 5 },
    notes: [
      "Sample opportunity 1 — deadline 15 Mar 2027 (Demo Foundation).",
      "Sample opportunity 2 — deadline 15 Mar 2027 (Example Trust).",
    ],
    ...overrides,
  };
}

export function renderReport(
  data: ReportData,
  tpl: EmailTemplate = DEFAULT_EMAIL_TEMPLATE,
): { subject: string; html: string } {
  const subject = reportSubject(data, tpl);
  const brand = tpl.brand_color;
  const ink = tpl.ink_color;
  const total = data.featured.length + data.others.length;
  const wash = softBrand(brand);

  const topCards = data.featured.map((item, i) => topCard(item, i, tpl, brand, ink)).join("");
  const sourceRows = data.bySource.map((g, i) => sourceRow(g, i, tpl, brand, ink)).join("");

  const notes = (data.notes?.length ? data.notes : []).filter(Boolean);
  const notesHtml = notes.length
    ? `<ul style="margin:0;padding-left:18px;">${notes.map((n) => `<li style="font-size:12px;color:#4b5563;line-height:1.6;margin-bottom:6px;">${esc(n)}</li>`).join("")}</ul>`
    : `<div style="font-size:12px;color:#9ca3af;">${esc(tpl.empty_notes)}</div>`;

  const summaryBlock = data.executiveSummary.trim()
    ? `<tr><td class="px" style="padding:14px 28px 0;">
    <div style="border-left:4px solid ${brand};background:${wash};padding:14px 16px;">
      <div style="font-size:12px;font-weight:bold;color:${brand};letter-spacing:.5px;margin-bottom:8px;">${esc(tpl.summary_heading)}</div>
      <div style="font-size:12px;color:#4b5563;line-height:1.65;">${esc(data.executiveSummary)}</div>
    </div>
  </td></tr>`
    : "";

  const topBlock =
    data.featured.length > 0
      ? `<tr><td class="px" style="padding:22px 28px 6px;">
    <div style="font-size:15px;font-weight:bold;color:${ink};border-bottom:1px solid #e5e7eb;padding-bottom:8px;margin-bottom:14px;">${esc(tpl.top_heading)}</div>
    <table width="100%" cellpadding="0" cellspacing="0">${topCards}</table>
  </td></tr>`
      : total > 0
        ? `<tr><td class="px" style="padding:22px 28px 6px;">
    <div style="font-size:14px;line-height:1.5;padding:10px 12px;border:1px solid #e3e8ef;border-radius:6px;background:#fff;color:#4b5563;">
      No strongly matching opportunities in this batch (nothing scored ${data.minFitToFeature} or more). The other new opportunities are listed by source below.
    </div>
  </td></tr>`
        : "";

  const emptySourceRow = `<tr><td colspan="5" style="padding:12px;font-size:12px;color:#9ca3af;">${esc(tpl.empty_source)}</td></tr>`;
  const html = fillHtml(tpl.html_body, {
    subject: esc(subject),
    brand,
    ink,
    org_eyebrow: esc(tpl.org_eyebrow),
    report_title: esc(tpl.report_title),
    report_subtitle: esc(tpl.report_subtitle),
    report_date: esc(data.reportDate),
    monitoring_label: esc(tpl.monitoring_label),
    monitoring_cycle: esc(data.monitoringCycle),
    overview_heading: esc(tpl.overview_heading),
    sites_scanned: String(data.stats.sitesScanned),
    opportunities_count: String(total),
    stat_sites_label: esc(tpl.stat_sites_label),
    stat_opps_label: esc(tpl.stat_opps_label),
    summary_block: summaryBlock,
    top_block: topBlock,
    by_source_heading: esc(tpl.by_source_heading),
    col_source: esc(tpl.col_source),
    col_opportunities: esc(tpl.col_opportunities),
    col_total: esc(tpl.col_total),
    col_relevance: esc(tpl.col_relevance),
    source_rows: sourceRows || emptySourceRow,
    notes_heading: esc(tpl.notes_heading),
    notes_html: notesHtml,
    footer_org: esc(tpl.footer_org),
    footer_disclaimer: esc(tpl.footer_disclaimer),
    console_url: safeHref(data.consoleUrl),
    run_id: String(data.runId),
  });

  return { subject, html };
}
