import { describe, expect, it } from "vitest";
import { normaliseDeadline } from "./deadline";

const T = "2026-12-03";

describe("normaliseDeadline", () => {
  it.each([
    ["2026-10-16", "2026-10-16"],
    ["16 October 2026", "2026-10-16"],
    ["October 16, 2026", "2026-10-16"],
    ["16 Oct 2026", "2026-10-16"],
    ["Oct. 16 2026", "2026-10-16"],
    ["16th of October, 2026", "2026-10-16"],
    ["Sept 3, 2027", "2027-09-03"],
    ["16/10/2026", "2026-10-16"],
    ["10/16/2026", "2026-10-16"],
    ["05/06/2027", "2027-06-05"],
    ["2026-10-16T23:59:00Z", "2026-10-16"],
    ["Deadline: 15 January 2027 at 17:00 CET", "2027-01-15"],
  ])("%s → %s", (raw, expected) => {
    expect(normaliseDeadline(raw, T).date).toBe(expected);
  });

  it("makes equivalent spellings compare equal, so they are not a change", () => {
    const a = normaliseDeadline("2026-10-16", T).date;
    const b = normaliseDeadline("16 October 2026", T).date;
    expect(a).toBe(b);
  });

  it("picks the next upcoming of several dates, or the latest if all have passed", () => {
    expect(normaliseDeadline("Concept note 1 Nov 2026; full proposal 15 Jan 2027", T).date).toBe("2027-01-15");
    expect(normaliseDeadline("Round 1: 10 Dec 2026, Round 2: 10 Mar 2027", T).date).toBe("2026-12-10");
    expect(normaliseDeadline("1 Sep 2026 and 1 Oct 2026", T).date).toBe("2026-10-01");
  });

  it("recognises rolling deadlines", () => {
    expect(normaliseDeadline("Rolling", T)).toEqual({ date: null, rolling: true });
    expect(normaliseDeadline("Applications accepted on an ongoing basis", T)).toEqual({ date: null, rolling: true });
  });

  it("returns nothing for placeholders and impossible dates", () => {
    expect(normaliseDeadline(null, T)).toEqual({ date: null, rolling: false });
    expect(normaliseDeadline("Not specified", T)).toEqual({ date: null, rolling: false });
    expect(normaliseDeadline("TBC", T)).toEqual({ date: null, rolling: false });
    expect(normaliseDeadline("31 June 2027", T).date).toBeNull();
  });
});
