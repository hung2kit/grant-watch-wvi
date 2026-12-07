import { describe, expect, it } from "vitest";
import { applyGuards, CONTRADICTION_CAP, contradictsItself, hasEvidence, shouldRenotify } from "./guards";
import type { ExtractedOpportunity } from "./opportunity";

const TODAY = "2026-12-03";
const item = (over: Partial<ExtractedOpportunity> = {}): ExtractedOpportunity => ({
  category: "Call for proposals",
  donor: "Example Foundation",
  opportunity_name: "Child protection in the Mekong",
  link: "https://donor.org/calls/1",
  launch_date: null,
  deadline: "2027-02-15",
  is_expired: false,
  sector: "Child protection",
  region: "Viet Nam, Laos",
  grant_value: null,
  eligibility: "International NGOs",
  summary: "Funding for community child protection.",
  fit_score: 82,
  fit_reason: "Strong match: child protection in Viet Nam.",
  ...over,
});
const guard = (i: ExtractedOpportunity, requireEvidence = true) => applyGuards(i, TODAY, { requireEvidence });

describe("evidence guard", () => {
  it("keeps an item with any one of deadline, launch date or grant value", () => {
    expect(hasEvidence(item({ deadline: "2027-01-01", launch_date: null, grant_value: null }))).toBe(true);
    expect(hasEvidence(item({ deadline: null, launch_date: "2026-11-01", grant_value: null }))).toBe(true);
    expect(hasEvidence(item({ deadline: null, launch_date: null, grant_value: "USD 100,000" }))).toBe(true);
    expect(hasEvidence(item({ deadline: "Rolling", launch_date: null, grant_value: null }))).toBe(true);
  });

  it("discards an item with none of them, including placeholder text", () => {
    const empty = item({ deadline: null, launch_date: "Not specified", grant_value: "N/A" });
    expect(hasEvidence(empty)).toBe(false);
    expect(guard(empty)).toEqual({ keep: false, reason: "no-evidence" });
    expect(guard(item({ deadline: "TBD", launch_date: "", grant_value: "unknown" })).keep).toBe(false);
  });

  it("is skipped when require_evidence is off", () => {
    expect(guard(item({ deadline: null, launch_date: null, grant_value: null }), false).keep).toBe(true);
  });
});

describe("expiry guard", () => {
  it("forces the score to 0 when the parsed deadline is in the past, whatever the model said", () => {
    const r = guard(item({ deadline: "30 November 2026", is_expired: false, fit_score: 90 }));
    expect(r.keep && r.value.item.fit_score).toBe(0);
    expect(r.keep && r.value.expired).toBe(true);
    expect(r.keep && r.value.item.is_expired).toBe(true);
    expect(r.keep && r.value.applied).toContain("expired");
  });

  it("keeps the score when the deadline is today or later, and corrects a wrong expired flag", () => {
    const r = guard(item({ deadline: "2026-12-03", is_expired: true, fit_score: 70 }));
    expect(r.keep && r.value.item.fit_score).toBe(70);
    expect(r.keep && r.value.expired).toBe(false);
    expect(r.keep && r.value.item.is_expired).toBe(false);
  });

  it("trusts the model's flag only when no date can be parsed", () => {
    const r = guard(item({ deadline: "Closed", is_expired: true, grant_value: "EUR 1m", fit_score: 60 }));
    expect(r.keep && r.value.item.fit_score).toBe(0);
    const rolling = guard(item({ deadline: "Rolling basis", is_expired: true, fit_score: 60 }));
    expect(rolling.keep && rolling.value.item.fit_score).toBe(60);
    expect(rolling.keep && rolling.value.rolling).toBe(true);
  });

  it("normalises the deadline", () => {
    const r = guard(item({ deadline: "16 October 2027, 17:00 CET" }));
    expect(r.keep && r.value.deadlineNorm).toBe("2027-10-16");
  });
});

describe("self-contradiction guard", () => {
  it.each([
    "Good thematic match, but applicants must be US-based organizations only.",
    "Restricted to organisations registered in the United Kingdom.",
    "Viet Nam is outside the target region of this call.",
    "Strong sector fit; however our countries are not listed among eligible countries.",
    "The organisation is not eligible because only local CSOs may apply.",
    "Only open to entities based in Kenya.",
  ])("caps the score when the reason says: %s", (reason) => {
    const r = guard(item({ fit_score: 88, fit_reason: reason }));
    expect(r.keep && r.value.item.fit_score).toBe(CONTRADICTION_CAP);
    expect(r.keep && r.value.applied).toContain("contradiction");
  });

  it.each([
    "Restricted to NGOs, which matches our organisation.",
    "Strong fit: child protection in Viet Nam, open to international NGOs.",
    "Eligible: INGOs working in Southeast Asia.",
  ])("leaves the score alone for a positive reason: %s", (reason) => {
    expect(contradictsItself(reason)).toBe(false);
    const r = guard(item({ fit_score: 88, fit_reason: reason }));
    expect(r.keep && r.value.item.fit_score).toBe(88);
  });

  it("never raises a score that is already below the cap", () => {
    const r = guard(item({ fit_score: 10, fit_reason: "Not eligible: US only." }));
    expect(r.keep && r.value.item.fit_score).toBe(10);
  });

  it("clamps out-of-range scores from the model", () => {
    expect((guard(item({ fit_score: 140 })) as { value: { item: { fit_score: number } } }).value.item.fit_score).toBe(100);
    expect((guard(item({ fit_score: -5 })) as { value: { item: { fit_score: number } } }).value.item.fit_score).toBe(0);
  });
});

describe("shouldRenotify", () => {
  it("only for a real deadline change", () => {
    expect(shouldRenotify("2026-10-16", "2026-10-16")).toBe(false);
    expect(shouldRenotify("2026-10-16", "2026-11-30")).toBe(true);
    expect(shouldRenotify(null, "2026-11-30")).toBe(true);
    expect(shouldRenotify("2026-10-16", null)).toBe(false);
    expect(shouldRenotify(null, null)).toBe(false);
  });
});
