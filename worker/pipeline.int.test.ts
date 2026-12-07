import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closePool, query, queryOne } from "../lib/db/client";
import { getSettings } from "../lib/db/settings";
import type { ExtractedOpportunity } from "../lib/domain/opportunity";
import type { AiProvider, MailMessage, SearchResult } from "../lib/services/types";
import { runPipeline, type PipelineDeps } from "./pipeline";

const NOW = new Date("2026-12-03T03:00:00Z");
const zeroUsage = { model: "gpt-5-mini", inputTokens: 1000, cachedInputTokens: 0, outputTokens: 200, webSearchCalls: 0 };

const opp = (over: Partial<ExtractedOpportunity>): ExtractedOpportunity => ({
  category: "Call for proposals",
  donor: "Donor",
  opportunity_name: "Opportunity",
  link: null,
  launch_date: null,
  deadline: "2027-02-01",
  is_expired: false,
  sector: "Education",
  region: "Viet Nam",
  grant_value: "USD 100,000",
  eligibility: "INGOs",
  summary: "Summary.",
  fit_score: 80,
  fit_reason: "Good match.",
  ...over,
});

/** Search results per domain; tests mutate this between runs to simulate a changing web. */
let web: Record<string, SearchResult[]>;
/** What the extraction model "reads" on each page. */
let pages: Record<string, ExtractedOpportunity[]>;
let extracted: string[];
let sent: MailMessage[];
let mailFails: boolean;

const ai: AiProvider = {
  async triage(cands) {
    return {
      decisions: cands.map((c) =>
        /job|vacanc/i.test(c.title)
          ? { url: c.url, read: false, reason: "Job advert, not a funding opportunity" }
          : /boiler/i.test(c.title)
            ? { url: c.url, read: false, reason: "Household energy subsidy for UK residents" }
            : { url: c.url, read: true, reason: "Lists open grant calls" },
      ),
      usage: zeroUsage,
    };
  },
  async extract(page) {
    extracted.push(page.url);
    return { items: pages[page.url] ?? [], usage: { ...zeroUsage, webSearchCalls: 1 } };
  },
  async narrate(input) {
    return {
      narrative: {
        executive_summary: `Batch with ${input.featured.length} strong matches.`,
        items: input.featured.map((f) => ({ link: f.link, headline: `Headline for ${f.opportunity_name}`, action_note: "Prepare a concept note." })),
      },
      usage: zeroUsage,
    };
  },
};

const deps: PipelineDeps = {
  search: () => ({
    async search(q) {
      const domain = /site:(\S+)/.exec(q)![1]!;
      return web[domain] ?? [];
    },
  }),
  ai: () => ai,
  fetcher: () => ({ fetchText: async () => "page text ".repeat(50) }),
  mailer: () => ({
    async send(msg) {
      if (mailFails) throw new Error("connect ECONNREFUSED 127.0.0.1:2525");
      sent.push(msg);
      return { messageId: "<test>" };
    },
  }),
  now: () => NOW,
  log: () => {},
};

async function run(runId = 1) {
  const settings = (await getSettings()).doc;
  await query(
    `INSERT INTO runs (id, trigger, config_snapshot) VALUES ($1, 'manual:test', $2) ON CONFLICT (id) DO NOTHING`,
    [runId, JSON.stringify(settings)],
  );
  return runPipeline({ runId, settings, signal: new AbortController().signal }, deps);
}

beforeEach(async () => {
  await query("TRUNCATE runs, run_triage, opportunities, pages, sources, recipients RESTART IDENTITY CASCADE");
  await query(
    `INSERT INTO sources (name, url, domain) VALUES
       ('Alpha Foundation', 'https://alpha.org/grants', 'alpha.org'),
       ('Beta Fund', 'https://beta.org/funding', 'beta.org'),
       ('Gamma Trust', 'https://www.gamma.org/calls', 'gamma.org')`,
  );
  await query("INSERT INTO recipients (email) VALUES ('team@example.org')");
  web = {
    "alpha.org": [
      { title: "Open calls 2027", link: "https://alpha.org/grants/open-calls", snippet: "Apply by 1 Feb 2027" },
      { title: "Alpha", link: "https://alpha.org/", snippet: "Homepage" },
      { title: "Finance officer vacancy", link: "https://alpha.org/jobs/finance-officer", snippet: "We are hiring" },
      { title: "About us", link: "https://alpha.org/about", snippet: "Who we are" },
    ],
    "beta.org": [
      { title: "Boiler upgrade grant", link: "https://beta.org/home/boiler-grant", snippet: "For homeowners" },
      { title: "Education RFP", link: "https://beta.org/funding/education-rfp", snippet: "RFP for education NGOs" },
      { title: "Annual report", link: "https://beta.org/files/report.pdf", snippet: "PDF" },
    ],
    "gamma.org": [{ title: "Calls for proposals", link: "https://www.gamma.org/calls/current", snippet: "Two calls open" }],
  };
  pages = {
    "https://alpha.org/grants/open-calls": [
      opp({ opportunity_name: "Alpha child protection call", link: "https://alpha.org/grants/cp-2027", deadline: "2027-02-01", fit_score: 88 }),
      opp({ opportunity_name: "Alpha no-evidence item", deadline: null, launch_date: null, grant_value: null }),
    ],
    "https://beta.org/funding/education-rfp": [
      opp({ opportunity_name: "Beta education RFP", deadline: "16 October 2026", fit_score: 90 }), // expired → score 0
    ],
    "https://www.gamma.org/calls/current": [
      opp({ opportunity_name: "Gamma WASH call", link: "/calls/wash", deadline: "15 January 2027", fit_score: 60 }),
      opp({ opportunity_name: "Gamma US-only call", link: "/calls/us", fit_score: 85, fit_reason: "Great fit but restricted to organizations based in the United States." }),
    ],
  };
  extracted = [];
  sent = [];
  mailFails = false;
});

afterAll(async () => {
  await closePool();
});

describe("discover and triage", () => {
  it("creates candidate rows and gives every rejected page a readable reason", async () => {
    const r = await run();
    expect(r.sitesScanned).toBe(3);

    const pageRows = await query<{ url: string; status: string | null; reject_reason: string | null; source_id: number }>(
      "SELECT url, status, reject_reason, source_id FROM pages ORDER BY url",
    );
    expect(pageRows.map((p) => p.url)).toEqual([
      "https://alpha.org/grants/open-calls",
      "https://alpha.org/jobs/finance-officer",
      "https://beta.org/funding/education-rfp",
      "https://beta.org/home/boiler-grant",
      "https://www.gamma.org/calls/current",
    ]);
    const rejected = pageRows.filter((p) => p.status === "rejected");
    expect(rejected).toHaveLength(2);
    for (const p of rejected) expect(p.reject_reason).toMatch(/\w{3,}/);

    const triage = await query<{ decision: string; url: string; reason: string }>("SELECT decision, url, reason FROM run_triage WHERE run_id = 1 ORDER BY url");
    expect(triage.filter((t) => t.decision === "filtered").map((t) => t.reason).sort()).toEqual(["file download", "homepage", "non-content page (/about)"]);
    expect(triage.filter((t) => t.decision === "reject")).toHaveLength(2);

    const sources = await query<{ last_ok_at: string | null }>("SELECT last_ok_at FROM sources");
    expect(sources.every((s) => s.last_ok_at !== null)).toBe(true);
  });
});

describe("extract and persist", () => {
  it("applies the guards and stores normalised deadlines", async () => {
    const r = await run();
    expect(r.pagesAnalyzed).toBe(3);
    const rows = await query<{ link: string; fit_score: number; deadline_norm: string | null; payload: ExtractedOpportunity }>(
      "SELECT link, fit_score, deadline_norm, payload FROM opportunities ORDER BY link",
    );
    expect(rows.map((o) => [o.link, o.fit_score, o.deadline_norm])).toEqual([
      ["https://alpha.org/grants/cp-2027", 88, "2027-02-01"],
      ["https://beta.org/funding/education-rfp", 0, "2026-10-16"],
      ["https://www.gamma.org/calls/us", 30, "2027-02-01"],
      ["https://www.gamma.org/calls/wash", 60, "2027-01-15"],
    ]);
    expect(r.opportunitiesFound).toBe(4);
    expect(r.opportunitiesNew).toBe(4);
    const page = await queryOne<{ status: string; next_recheck_at: string; analyze_count: number }>(
      "SELECT status, next_recheck_at, analyze_count FROM pages WHERE url = 'https://alpha.org/grants/open-calls'",
    );
    expect(page).toMatchObject({ status: "open", analyze_count: 1, next_recheck_at: "2026-12-17T03:00:00.000Z" });
    const expiredPage = await queryOne<{ status: string }>("SELECT status FROM pages WHERE url = 'https://beta.org/funding/education-rfp'");
    expect(expiredPage!.status).toBe("expired");
    expect(r.costUsd).toBeGreaterThan(0);
  });

  it("re-running against unchanged pages analyses nothing", async () => {
    await run(1);
    extracted = [];
    const again = await run(2);
    expect(extracted).toEqual([]);
    expect(again.pagesAnalyzed).toBe(0);
    expect(await query("SELECT 1 FROM run_triage WHERE run_id = 2 AND decision <> 'filtered'")).toHaveLength(0);
  });

  it("re-reads a page whose snippet changed, and re-notifies only on a real deadline change", async () => {
    await run(1);
    expect(sent).toHaveLength(1);

    // Same date in a different spelling: the page is re-read but nobody is re-notified.
    web["alpha.org"]![0]!.snippet = "Apply by 1 February 2027";
    pages["https://alpha.org/grants/open-calls"]![0]!.deadline = "1 February 2027";
    extracted = [];
    const second = await run(2);
    expect(extracted).toEqual(["https://alpha.org/grants/open-calls"]);
    expect(second.emailSentAt).toBeNull();
    expect((await queryOne<{ notified_at: string | null }>("SELECT notified_at FROM opportunities WHERE link = 'https://alpha.org/grants/cp-2027'"))!.notified_at).not.toBeNull();

    // The deadline is extended: that is worth an email.
    web["alpha.org"]![0]!.snippet = "Deadline extended to 1 March 2027";
    pages["https://alpha.org/grants/open-calls"]![0]!.deadline = "2027-03-01";
    const third = await run(3);
    expect(third.emailSentAt).not.toBeNull();
    expect(sent).toHaveLength(2);
    expect(sent[1]!.html).toContain("Alpha child protection call");
    expect((await queryOne<{ deadline_norm: string }>("SELECT deadline_norm FROM opportunities WHERE link = 'https://alpha.org/grants/cp-2027'"))!.deadline_norm).toBe("2027-03-01");
  });
});

describe("rank, render and send", () => {
  it("sends one email ordered by fit and marks only what was reported", async () => {
    const r = await run();
    expect(r.recipientsCount).toBe(1);
    expect(sent).toHaveLength(1);
    const { subject, html, to } = sent[0]!;
    expect(to).toEqual(["team@example.org"]);
    expect(subject).toBe("[Funding Alert] 3 new funding opportunities for WVIV — 03 Dec 2026");
    expect(html).toContain("Grant Opportunities Report");
    expect(html).toContain("World Vision International in Vietnam");
    // Expired item is not reported; featured order follows fit score.
    expect(html).not.toContain("Beta education RFP");
    expect(html.indexOf("Headline for Alpha child protection call")).toBeLessThan(html.indexOf("Headline for Gamma WASH call"));
    expect(html).toContain("Gamma US-only call");
    const unsent = await query<{ link: string }>("SELECT link FROM opportunities WHERE notified_at IS NULL ORDER BY link");
    expect(unsent.map((u) => u.link)).toEqual(["https://beta.org/funding/education-rfp"]);
  });

  it("a failed send leaves everything unreported and fails the run", async () => {
    mailFails = true;
    const r = await run();
    expect(r.status).toBe("failed");
    expect(r.note).toMatch(/could not be sent: connect ECONNREFUSED/);
    expect(r.emailSentAt).toBeNull();
    expect(await query("SELECT 1 FROM opportunities WHERE notified_at IS NOT NULL")).toHaveLength(0);

    // The next run retries the same opportunities.
    mailFails = false;
    const retry = await run(2);
    expect(retry.pagesAnalyzed).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.html).toContain("Alpha child protection call");
  });

  it("says plainly when nothing clears the bar", async () => {
    for (const list of Object.values(pages)) for (const o of list) o.fit_score = 40;
    await run();
    expect(sent[0]!.subject).toContain("3 new funding opportunities for WVIV");
    expect(sent[0]!.html).toContain("No strongly matching opportunities in this batch");
  });

  it("skips the run when no website is active", async () => {
    await query("UPDATE sources SET active = false");
    const r = await run();
    expect(r.status).toBe("skipped");
    expect(sent).toHaveLength(0);
  });
});
