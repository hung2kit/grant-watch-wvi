import { describe, expect, it } from "vitest";
import { diffJson } from "./diff";

describe("diffJson", () => {
  it("lists only changed leaves, with dotted paths", () => {
    const before = { schedule: { every_n_days: 3, at_time: "09:30", timezone: "Asia/Ho_Chi_Minh" }, org_profile: "A" };
    const after = { schedule: { every_n_days: 7, at_time: "09:30", timezone: "Asia/Ho_Chi_Minh" }, org_profile: "A" };
    expect(diffJson(before, after)).toEqual([{ path: "schedule.every_n_days", before: 3, after: 7 }]);
  });

  it("lists every field for a create or delete", () => {
    expect(diffJson(null, { name: "Donor", active: true })).toEqual([
      { path: "active", before: null, after: true },
      { path: "name", before: null, after: "Donor" },
    ]);
    expect(diffJson({ email: "a@b.org" }, null)).toEqual([{ path: "email", before: "a@b.org", after: null }]);
  });

  it("compares arrays whole and treats undefined as null", () => {
    expect(diffJson({ tags: [1, 2] }, { tags: [1, 2] })).toEqual([]);
    expect(diffJson({ tags: [1, 2] }, { tags: [2, 1] })).toHaveLength(1);
    expect(diffJson({ note: null }, {})).toEqual([]);
  });
});
