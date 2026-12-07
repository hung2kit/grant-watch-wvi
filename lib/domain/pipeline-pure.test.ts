import { describe, expect, it } from "vitest";
import { estimateCostUsd } from "./cost";
import { snippetHash } from "./hash";
import { opportunityKeys } from "./links";
import { compareForReport, fitLevel, splitForReport } from "./ranking";
import { classifyPage, selectPages, type KnownPage } from "./select";
import { filterCandidateUrl } from "./urlFilter";

describe("filterCandidateUrl", () => {
  it.each([
    ["https://donor.org/", "homepage"],
    ["https://donor.org", "homepage"],
    ["https://donor.org/about-us/", "non-content page (/about-us)"],
    ["https://donor.org/en/contact", "non-content page (/contact)"],
    ["https://donor.org/privacy", "non-content page (/privacy)"],
    ["https://donor.org/user/login?next=/grants", "non-content page (/login)"],
    ["https://donor.org/news/tag/grants", "non-content page (/tag)"],
    ["https://donor.org/category/funding/", "non-content page (/category)"],
    ["https://donor.org/files/call.pdf", "file download"],
    ["https://donor.org/img/banner.JPG", "file download"],
    ["mailto:grants@donor.org", "not a web address"],
  ])("rejects %s (%s)", (url, reason) => {
    expect(filterCandidateUrl(url)).toEqual({ ok: false, reason });
  });

  it("keeps content pages and canonicalises them", () => {
    expect(filterCandidateUrl("https://Donor.org/grants/open-calls?utm_source=x&page=2#top")).toEqual({
      ok: true,
      url: "https://donor.org/grants/open-calls?page=2",
    });
    expect(filterCandidateUrl("https://donor.org/about-our-grants").ok).toBe(true);
    expect(filterCandidateUrl("https://donor.org/?p=123").ok).toBe(true);
  });
});

describe("snippetHash", () => {
  it("ignores case and whitespace but not content", () => {
    expect(snippetHash("Open Call", "Apply  by 1 May")).toBe(snippetHash("open call", "apply by 1 may "));
    expect(snippetHash("Open Call", "Apply by 1 May")).not.toBe(snippetHash("Open Call", "Apply by 2 May"));
  });
});

describe("classifyPage / selectPages", () => {
  const now = new Date("2026-12-03T00:00:00Z");
  const known = (over: Partial<KnownPage>): KnownPage => ({
    snippet_hash: "h1",
    status: "open",
    last_analyzed_at: "2026-11-01T00:00:00Z",
    next_recheck_at: "2026-12-10T00:00:00Z",
    ...over,
  });

  it("classifies new, changed, due and unchanged pages", () => {
    expect(classifyPage(undefined, "h1", now)).toEqual({ kind: "new" });
    expect(classifyPage(known({ status: null, last_analyzed_at: null, snippet_hash: null }), "h1", now)).toEqual({ kind: "new" });
    expect(classifyPage(known({}), "h2", now)).toEqual({ kind: "changed" });
    expect(classifyPage(known({ next_recheck_at: "2026-12-01T00:00:00Z" }), "h1", now)).toEqual({ kind: "due", overdueMs: 2 * 86_400_000 });
    expect(classifyPage(known({}), "h1", now)).toEqual({ kind: "unchanged" });
    expect(classifyPage(known({ status: "rejected", last_analyzed_at: null }), "h1", now)).toEqual({ kind: "unchanged" });
  });

  it("orders new, changed, most overdue, then URL, and respects the limit", () => {
    const pages = [
      { url: "https://a.org/z", freshness: { kind: "due", overdueMs: 10 } as const },
      { url: "https://a.org/y", freshness: { kind: "due", overdueMs: 99 } as const },
      { url: "https://a.org/x", freshness: { kind: "changed" } as const },
      { url: "https://a.org/c", freshness: { kind: "new" } as const },
      { url: "https://a.org/b", freshness: { kind: "unchanged" } as const },
      { url: "https://a.org/a", freshness: { kind: "new" } as const },
    ];
    expect(selectPages(pages, 10).map((p) => p.url)).toEqual([
      "https://a.org/a",
      "https://a.org/c",
      "https://a.org/x",
      "https://a.org/y",
      "https://a.org/z",
    ]);
    expect(selectPages(pages, 2).map((p) => p.url)).toEqual(["https://a.org/a", "https://a.org/c"]);
  });

  it("picks the same subset regardless of input order when everything is new", () => {
    const urls = Array.from({ length: 30 }, (_, i) => `https://d.org/p/${String(i).padStart(2, "0")}`);
    const asPages = (list: string[]) => list.map((url) => ({ url, freshness: { kind: "new" } as const }));
    const shuffled = [...urls].sort(() => Math.random() - 0.5);
    expect(selectPages(asPages(shuffled), 5)).toEqual(selectPages(asPages(urls), 5));
  });
});

describe("report ranking", () => {
  it("maps scores to fit levels", () => {
    expect([fitLevel(75), fitLevel(74), fitLevel(55), fitLevel(54), fitLevel(0)]).toEqual(["high", "medium", "medium", "low", "low"]);
  });

  it("orders by fit, then sooner deadline (undated last), then link", () => {
    const items = [
      { link: "b", fit_score: 80, deadline_norm: null },
      { link: "a", fit_score: 80, deadline_norm: null },
      { link: "c", fit_score: 80, deadline_norm: "2027-01-01" },
      { link: "d", fit_score: 90, deadline_norm: "2027-06-01" },
    ];
    expect([...items].sort(compareForReport).map((i) => i.link)).toEqual(["d", "c", "a", "b"]);
  });

  it("features at most five items at or above the threshold, and nothing when none clear it", () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ link: `l${i}`, fit_score: 50 + i * 5, deadline_norm: null }));
    const { featured, others } = splitForReport(items, 55);
    expect(featured.map((f) => f.fit_score)).toEqual([85, 80, 75, 70, 65]);
    expect(others.map((f) => f.fit_score)).toEqual([60, 55, 50]);
    expect(splitForReport(items.map((i) => ({ ...i, fit_score: 40 })), 55).featured).toEqual([]);
  });
});

describe("opportunityKeys", () => {
  const page = "https://donor.org/calls";
  it("uses each item's own link, resolving relative links", () => {
    expect(opportunityKeys(page, [{ link: "/calls/a?utm_source=x", opportunity_name: "A" }, { link: "https://donor.org/calls/b", opportunity_name: "B" }])).toEqual([
      "https://donor.org/calls/a",
      "https://donor.org/calls/b",
    ]);
  });
  it("falls back to the page URL, disambiguating items that share it", () => {
    expect(opportunityKeys(page, [{ link: null, opportunity_name: "Only one" }])).toEqual([page]);
    expect(opportunityKeys(page, [{ link: null, opportunity_name: "Small Grants" }, { link: page, opportunity_name: "Big Grants" }])).toEqual([
      `${page}#small-grants`,
      `${page}#big-grants`,
    ]);
  });
});

describe("estimateCostUsd", () => {
  it("prices tokens and web searches, falling back for unknown models", () => {
    const cost = estimateCostUsd([
      { model: "gpt-5-mini", inputTokens: 1_000_000, cachedInputTokens: 0, outputTokens: 100_000, webSearchCalls: 2 },
      { model: "gpt-5-mini-2025-08-07", inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, webSearchCalls: 1 },
    ]);
    expect(cost).toBeCloseTo(0.25 + 0.2 + 0.03, 4);
    expect(estimateCostUsd([{ model: "mystery", inputTokens: 1_000_000, cachedInputTokens: 0, outputTokens: 0, webSearchCalls: 0 }])).toBeGreaterThan(0);
  });
});
