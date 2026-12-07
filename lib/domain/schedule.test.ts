import { describe, expect, it } from "vitest";
import type { ScheduleSettings } from "../settings";
import { addCalendarDays, dueSlot, nextSlot, upcomingRuns, zonedTimeToUtc } from "./schedule";

const sched = (over: Partial<ScheduleSettings> = {}): ScheduleSettings => ({
  every_n_days: 1,
  at_time: "09:00",
  timezone: "America/New_York",
  enabled: true,
  ...over,
});
const at = (iso: string) => new Date(iso);
const iso = (d: Date | null) => d?.toISOString() ?? null;

describe("addCalendarDays", () => {
  it.each([
    ["2026-01-31", 1, "2026-02-01"],
    ["2026-02-28", 1, "2026-03-01"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2028-02-29", 1, "2028-03-01"],
    ["2026-04-30", 1, "2026-05-01"],
    ["2026-12-31", 2, "2027-01-02"],
    ["2026-01-30", 30, "2026-03-01"],
  ])("%s + %i = %s", (date, n, expected) => {
    expect(addCalendarDays(date, n)).toBe(expected);
  });
});

describe("zonedTimeToUtc", () => {
  it("converts an ordinary time", () => {
    expect(iso(zonedTimeToUtc("2026-12-03", "10:00", "Asia/Ho_Chi_Minh"))).toBe("2026-12-03T03:00:00.000Z");
  });

  it("moves a time inside the spring-forward gap forward, never backward", () => {
    // New York skips 02:00–03:00 on 8 Mar 2026; 02:30 does not exist and becomes 03:30 EDT.
    expect(iso(zonedTimeToUtc("2026-03-08", "02:30", "America/New_York"))).toBe("2026-03-08T07:30:00.000Z");
    // London skips 01:00–02:00 on 29 Mar 2026.
    expect(iso(zonedTimeToUtc("2026-03-29", "01:30", "Europe/London"))).toBe("2026-03-29T01:30:00.000Z");
    // Sydney skips 02:00–03:00 on 4 Oct 2026.
    expect(iso(zonedTimeToUtc("2026-10-04", "02:15", "Australia/Sydney"))).toBe("2026-10-03T16:15:00.000Z");
  });

  it("resolves a repeated fall-back time to its first occurrence", () => {
    // 01:30 happens twice in New York on 1 Nov 2026: first in EDT (05:30Z), then EST (06:30Z).
    expect(iso(zonedTimeToUtc("2026-11-01", "01:30", "America/New_York"))).toBe("2026-11-01T05:30:00.000Z");
  });
});

describe("nextSlot", () => {
  it("counts every N days from the last scheduled slot", () => {
    const s = sched({ every_n_days: 2, at_time: "10:00", timezone: "Asia/Ho_Chi_Minh" });
    const next = nextSlot(s, { lastSlot: at("2026-12-01T03:00:00Z"), since: at("2026-01-01T00:00:00Z") });
    expect(iso(next)).toBe("2026-12-03T03:00:00.000Z");
  });

  it("keeps the wall-clock time across the spring-forward boundary (23-hour day)", () => {
    const next = nextSlot(sched(), { lastSlot: at("2026-03-07T14:00:00Z"), since: at("2026-01-01") });
    expect(iso(next)).toBe("2026-03-08T13:00:00.000Z"); // 09:00 EDT
  });

  it("keeps the wall-clock time across the fall-back boundary (25-hour day)", () => {
    const next = nextSlot(sched(), { lastSlot: at("2026-10-31T13:00:00Z"), since: at("2026-01-01") });
    expect(iso(next)).toBe("2026-11-01T14:00:00.000Z"); // 09:00 EST
  });

  it("returns to the requested time the day after a gap shifted it", () => {
    const s = sched({ at_time: "02:30" });
    const shifted = nextSlot(s, { lastSlot: at("2026-03-07T07:30:00Z"), since: at("2026-01-01") });
    expect(iso(shifted)).toBe("2026-03-08T07:30:00.000Z"); // 03:30 EDT (02:30 does not exist)
    const back = nextSlot(s, { lastSlot: shifted, since: at("2026-01-01") });
    expect(iso(back)).toBe("2026-03-09T06:30:00.000Z"); // 02:30 EDT
  });

  it("rolls over month and year ends", () => {
    const s = sched({ every_n_days: 3, at_time: "10:00", timezone: "Asia/Ho_Chi_Minh" });
    const since = at("2026-01-01");
    expect(iso(nextSlot(s, { lastSlot: at("2026-01-30T03:00:00Z"), since }))).toBe("2026-02-02T03:00:00.000Z");
    expect(iso(nextSlot(s, { lastSlot: at("2028-02-27T03:00:00Z"), since }))).toBe("2028-03-01T03:00:00.000Z");
    expect(iso(nextSlot(s, { lastSlot: at("2026-12-30T03:00:00Z"), since }))).toBe("2027-01-02T03:00:00.000Z");
  });

  it("uses the local calendar date of the last slot, not the UTC date", () => {
    // 07:00 in Ho Chi Minh on 1 Dec is 00:00Z on 1 Dec; 06:00 local is still 30 Nov in UTC.
    const s = sched({ at_time: "06:00", timezone: "Asia/Ho_Chi_Minh" });
    const next = nextSlot(s, { lastSlot: at("2026-11-30T23:00:00Z"), since: at("2026-01-01") });
    expect(iso(next)).toBe("2026-12-01T23:00:00.000Z"); // 06:00 on 2 Dec local
  });

  it("without history, picks the first HH:MM after `since`", () => {
    const s = sched({ at_time: "10:00", timezone: "Asia/Ho_Chi_Minh" });
    expect(iso(nextSlot(s, { lastSlot: null, since: at("2026-12-03T01:00:00Z") }))).toBe("2026-12-03T03:00:00.000Z");
    expect(iso(nextSlot(s, { lastSlot: null, since: at("2026-12-03T04:00:00Z") }))).toBe("2026-12-04T03:00:00.000Z");
  });
});

describe("dueSlot", () => {
  const s = sched({ every_n_days: 2, at_time: "10:00", timezone: "Asia/Ho_Chi_Minh" });
  const ctx = { lastSlot: at("2026-12-01T03:00:00Z"), since: at("2026-01-01") };

  it("is null before the slot and the slot itself once it passes", () => {
    expect(dueSlot(s, ctx, at("2026-12-03T02:59:00Z"))).toBeNull();
    expect(iso(dueSlot(s, ctx, at("2026-12-03T03:00:00Z")))).toBe("2026-12-03T03:00:00.000Z");
  });

  it("gives the same slot to every tick inside one cycle, so the slot works as an idempotency key", () => {
    const a = dueSlot(s, ctx, at("2026-12-03T03:05:00Z"));
    const b = dueSlot(s, ctx, at("2026-12-03T03:15:00Z"));
    const c = dueSlot(s, ctx, at("2026-12-04T22:00:00Z"));
    expect(iso(a)).toBe("2026-12-03T03:00:00.000Z");
    expect(iso(b)).toBe(iso(a));
    expect(iso(c)).toBe(iso(a));
  });

  it("returns only the latest missed slot after a long outage", () => {
    const due = dueSlot(s, ctx, at("2026-12-20T12:00:00Z"));
    expect(iso(due)).toBe("2026-12-19T03:00:00.000Z");
    // and once that catch-up run exists, nothing else is due until the next aligned slot
    expect(dueSlot(s, { ...ctx, lastSlot: due }, at("2026-12-20T12:00:00Z"))).toBeNull();
  });

  it("is null when the schedule is switched off", () => {
    expect(dueSlot({ ...s, enabled: false }, ctx, at("2026-12-20T12:00:00Z"))).toBeNull();
  });

  it("handles a daily schedule across the fall-back day without running twice", () => {
    const daily = sched({ at_time: "01:30" });
    const first = dueSlot(daily, { lastSlot: at("2026-10-31T05:30:00Z"), since: at("2026-01-01") }, at("2026-11-01T05:40:00Z"));
    expect(iso(first)).toBe("2026-11-01T05:30:00.000Z");
    // the second 01:30 (EST) one hour later is not a new slot
    expect(dueSlot(daily, { lastSlot: first, since: at("2026-01-01") }, at("2026-11-01T06:40:00Z"))).toBeNull();
  });
});

describe("upcomingRuns", () => {
  const s = sched({ every_n_days: 2, at_time: "10:00", timezone: "Asia/Ho_Chi_Minh" });

  it("lists the next three runs", () => {
    const runs = upcomingRuns(s, { lastSlot: at("2026-12-01T03:00:00Z"), since: at("2026-01-01") }, at("2026-12-02T00:00:00Z"));
    expect(runs.map((r) => [iso(r.at), r.overdue])).toEqual([
      ["2026-12-03T03:00:00.000Z", false],
      ["2026-12-05T03:00:00.000Z", false],
      ["2026-12-07T03:00:00.000Z", false],
    ]);
  });

  it("flags an overdue run first and continues the series from it", () => {
    const runs = upcomingRuns(s, { lastSlot: at("2026-12-01T03:00:00Z"), since: at("2026-01-01") }, at("2026-12-04T00:00:00Z"));
    expect(runs.map((r) => [iso(r.at), r.overdue])).toEqual([
      ["2026-12-03T03:00:00.000Z", true],
      ["2026-12-05T03:00:00.000Z", false],
      ["2026-12-07T03:00:00.000Z", false],
    ]);
  });

  it("is empty when the schedule is off", () => {
    expect(upcomingRuns({ ...s, enabled: false }, { lastSlot: null, since: at("2026-01-01") }, at("2026-12-04"))).toEqual([]);
  });
});
