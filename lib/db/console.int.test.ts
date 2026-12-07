import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditQuery, listAudit } from "./audit";
import { closePool, query } from "./client";
import { listOpportunities, opportunityQuery } from "./opportunities";
import { getDashboardStats } from "./stats";

const TZ = "Asia/Ho_Chi_Minh"; // UTC+7

beforeEach(async () => {
  await query("TRUNCATE audit_log, runs, run_triage, opportunities, pages, sources, recipients RESTART IDENTITY CASCADE");
});

afterAll(async () => {
  await closePool();
});

describe("audit log query", () => {
  it("filters whole days in the organisation's timezone", async () => {
    // 2026-12-02 23:30 local = 16:30Z; 2026-12-03 00:30 local = 17:30Z on the 2nd.
    await query(
      `INSERT INTO audit_log (at, actor, entity, entity_id, action, before, after) VALUES
         ('2026-12-02T16:30:00Z', 'a@x.org', 'source', '1', 'create', NULL, '{"name":"A"}'),
         ('2026-12-02T17:30:00Z', 'b@x.org', 'settings', '1', 'update', '{"v":1}', '{"v":2}'),
         ('2026-12-03T16:59:00Z', 'b@x.org', 'recipient', '2', 'delete', '{"email":"r@x.org"}', NULL)`,
    );
    const day = await listAudit(auditQuery.parse({ from: "2026-12-03", to: "2026-12-03" }), TZ);
    expect(day.rows.map((r) => r.action)).toEqual(["delete", "update"]);
    const byActor = await listAudit(auditQuery.parse({ actor: "a@x.org" }), TZ);
    expect(byActor.total).toBe(1);
    expect(byActor.actors).toEqual(["a@x.org", "b@x.org"]);
    expect(() => auditQuery.parse({ entity: "users" })).toThrow();
  });
});

describe("opportunity list and dashboard", () => {
  beforeEach(async () => {
    await query("INSERT INTO sources (name, url, domain) VALUES ('S', 'https://s.org/g', 's.org')");
    await query(
      `INSERT INTO opportunities (link, source_id, payload, deadline_norm, fit_score, notified_at, dismissed_at) VALUES
         ('https://s.org/a', 1, '{"opportunity_name":"Alpha 100% match","donor":"D1"}', '2026-12-10', 90, NULL, NULL),
         ('https://s.org/b', 1, '{"opportunity_name":"Beta","donor":"D2"}', '2027-03-01', 60, now(), NULL),
         ('https://s.org/c', 1, '{"opportunity_name":"Closed","donor":"D1"}', '2026-11-01', 95, NULL, NULL),
         ('https://s.org/d', 1, '{"opportunity_name":"Gone","donor":"D1"}', '2027-01-01', 80, NULL, now()),
         ('https://s.org/e', 1, '{"opportunity_name":"Rolling","donor":"D3","is_expired":false}', NULL, 40, NULL, NULL)`,
    );
  });

  it("hides closed and dismissed by default and sorts deadlines with blanks last", async () => {
    const r = await listOpportunities(opportunityQuery.parse({ sort: "deadline" }), "2026-12-03");
    expect(r.rows.map((o) => o.opportunity_name)).toEqual(["Alpha 100% match", "Beta", "Rolling"]);
    const all = await listOpportunities(opportunityQuery.parse({ hide_expired: "false", show_dismissed: "true" }), "2026-12-03");
    expect(all.total).toBe(5);
  });

  it("treats search wildcards literally", async () => {
    const r = await listOpportunities(opportunityQuery.parse({ q: "100%" }), "2026-12-03");
    expect(r.rows.map((o) => o.link)).toEqual(["https://s.org/a"]);
    const none = await listOpportunities(opportunityQuery.parse({ q: "_" }), "2026-12-03");
    expect(none.total).toBe(0);
  });

  it("counts dashboard tiles from the same open set", async () => {
    const s = await getDashboardStats(new Date("2026-12-03T03:00:00Z"));
    expect(s.opportunities).toMatchObject({ open: 3, strong: 1, unreported: 2 });
    expect(s.warnings.map((w) => w.id)).toContain("no-recipients");
  });
});
