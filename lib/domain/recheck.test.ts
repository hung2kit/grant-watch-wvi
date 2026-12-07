import { describe, expect, it } from "vitest";
import { nextRecheckAt, pageStatus, recheckDays } from "./recheck";

const R = { soon_days: 3, open_days: 14, rolling_days: 14, expired_days: 30, barren_days: 21, deadline_soon_days: 14 };
const T = "2026-12-03";
const f = (deadlineNorm: string | null, opts: { rolling?: boolean; expired?: boolean } = {}) => ({
  deadlineNorm,
  rolling: opts.rolling ?? false,
  expired: opts.expired ?? false,
});

describe("pageStatus", () => {
  it("a page with nothing on it is barren", () => {
    expect(pageStatus([], T, R)).toBe("barren");
  });

  it("a deadline within the closing-soon window makes the page 'soon', boundary included", () => {
    expect(pageStatus([f("2026-12-10")], T, R)).toBe("soon");
    expect(pageStatus([f("2026-12-17")], T, R)).toBe("soon"); // exactly 14 days
    expect(pageStatus([f("2026-12-18")], T, R)).toBe("open"); // 15 days
  });

  it("a distant deadline is 'open'; a rolling or undated one is 'rolling'", () => {
    expect(pageStatus([f("2027-03-01")], T, R)).toBe("open");
    expect(pageStatus([f(null, { rolling: true })], T, R)).toBe("rolling");
    expect(pageStatus([f(null)], T, R)).toBe("rolling");
  });

  it("only expired items make the page 'expired'", () => {
    expect(pageStatus([f("2026-11-01", { expired: true }), f("2026-10-01", { expired: true })], T, R)).toBe("expired");
  });

  it("the most urgent live item wins", () => {
    expect(pageStatus([f("2026-11-01", { expired: true }), f("2027-03-01"), f("2026-12-05")], T, R)).toBe("soon");
    expect(pageStatus([f(null, { rolling: true }), f("2027-03-01")], T, R)).toBe("open");
    expect(pageStatus([f("2026-11-01", { expired: true }), f(null, { rolling: true })], T, R)).toBe("rolling");
  });
});

describe("recheck interval", () => {
  it("maps each status to its configured interval", () => {
    expect(recheckDays("soon", R)).toBe(3);
    expect(recheckDays("open", R)).toBe(14);
    expect(recheckDays("rolling", R)).toBe(14);
    expect(recheckDays("expired", R)).toBe(30);
    expect(recheckDays("barren", R)).toBe(21);
    expect(recheckDays("rejected", R)).toBe(21);
  });

  it("computes the next recheck time from now", () => {
    const now = new Date("2026-12-03T03:00:00Z");
    expect(nextRecheckAt("soon", now, R).toISOString()).toBe("2026-12-06T03:00:00.000Z");
    expect(nextRecheckAt("expired", now, { ...R, expired_days: 30 }).toISOString()).toBe("2027-01-02T03:00:00.000Z");
  });
});
