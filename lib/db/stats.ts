import { FIT_HIGH } from "../domain/ranking";
import { addCalendarDays, localDate, upcomingRuns } from "../domain/schedule";
import { HEARTBEAT_STALE_SECONDS } from "../runs";
import { queryOne } from "./client";
import { recentRuns, type RunSummary } from "./runs";
import { getScheduleContext, getSettings } from "./settings";

export interface Warning {
  id: string;
  message: string;
  href: string;
  action: string;
}

export interface DashboardStats {
  today: string;
  sources: { active: number; total: number; unreachable: { id: number; name: string }[] };
  recipients: { active: number };
  opportunities: { open: number; strong: number; closingSoon: number; unreported: number; closingSoonDays: number; closingSoonUntil: string };
  activeRun: RunSummary | null;
  recentRuns: RunSummary[];
  nextRun: { at: string; overdue: boolean; timezone: string } | null;
  scheduleEnabled: boolean;
  warnings: Warning[];
}

export async function getDashboardStats(now = new Date()): Promise<DashboardStats> {
  const [settings, ctx, runs] = await Promise.all([getSettings(), getScheduleContext(), recentRuns(5)]);
  const s = settings.doc;
  const today = localDate(now, s.schedule.timezone);
  const soonUntil = addCalendarDays(today, s.recheck.deadline_soon_days);
  // A website counts as unreachable once it has missed its last three scheduled intervals.
  const staleDays = Math.max(3, s.schedule.every_n_days * 3);

  const row = (await queryOne<{
    sources_active: number;
    sources_total: number;
    unreachable: { id: number; name: string }[];
    recipients_active: number;
    open: number;
    strong: number;
    closing_soon: number;
    unreported: number;
  }>(
    `WITH open_opps AS (
       SELECT fit_score, deadline_norm, notified_at FROM opportunities
       WHERE dismissed_at IS NULL
         AND (deadline_norm >= $1::date OR (deadline_norm IS NULL AND coalesce(payload->>'is_expired','false') <> 'true')))
     SELECT
       (SELECT count(*)::int FROM sources WHERE active) AS sources_active,
       (SELECT count(*)::int FROM sources) AS sources_total,
       (SELECT coalesce(json_agg(json_build_object('id', id, 'name', name) ORDER BY name), '[]')
          FROM sources
          WHERE active AND created_at < now() - make_interval(days => $4)
            AND coalesce(last_ok_at, 'epoch') < now() - make_interval(days => $4)
            AND EXISTS (SELECT 1 FROM runs WHERE finished_at IS NOT NULL AND started_at > sources.created_at)) AS unreachable,
       (SELECT count(*)::int FROM recipients WHERE active) AS recipients_active,
       (SELECT count(*)::int FROM open_opps) AS open,
       (SELECT count(*)::int FROM open_opps WHERE fit_score >= $3) AS strong,
       (SELECT count(*)::int FROM open_opps WHERE deadline_norm <= $2::date) AS closing_soon,
       (SELECT count(*)::int FROM open_opps WHERE notified_at IS NULL) AS unreported`,
    [today, soonUntil, FIT_HIGH, staleDays],
  ))!;

  const active = runs.find((r) => r.status === "running") ?? null;
  const next = upcomingRuns(s.schedule, ctx, now, 1)[0];

  const warnings: Warning[] = [];
  if (row.sources_active === 0) {
    warnings.push({ id: "no-sources", message: "No websites are being watched, so runs will find nothing.", href: "/sources", action: "Add a website" });
  }
  if (row.recipients_active === 0) {
    warnings.push({ id: "no-recipients", message: "Nobody will receive the report: there are no active recipients.", href: "/recipients", action: "Add a recipient" });
  }
  if (!s.schedule.enabled) {
    warnings.push({ id: "schedule-off", message: "Scheduled runs are turned off. Runs only happen when someone clicks Run now.", href: "/schedule", action: "Turn on" });
  }
  const finished = runs.filter((r) => r.status !== "running");
  if (finished[0]?.status === "failed") {
    const streak = finished.findIndex((r) => r.status !== "failed");
    const n = streak === -1 ? finished.length : streak;
    warnings.push({
      id: "last-run-failed",
      message: `${n > 1 ? `The last ${n} runs failed` : "The last run failed"}: ${finished[0].error ?? "no reason recorded"}`,
      href: `/runs?id=${finished[0].id}`,
      action: "View run",
    });
  }
  if (active?.heartbeat_at && now.getTime() - new Date(active.heartbeat_at).getTime() > HEARTBEAT_STALE_SECONDS * 1000) {
    warnings.push({ id: "worker-silent", message: "The current run has stopped reporting progress. The worker may be down.", href: `/runs?id=${active.id}`, action: "View run" });
  }
  if (row.unreachable.length) {
    const names = row.unreachable.slice(0, 3).map((u) => u.name).join(", ");
    const more = row.unreachable.length > 3 ? ` and ${row.unreachable.length - 3} more` : "";
    warnings.push({
      id: "unreachable",
      message: `No search results from ${names}${more} in the last ${staleDays} days. Check the address is still right.`,
      href: "/sources",
      action: "Review websites",
    });
  }

  return {
    today,
    sources: { active: row.sources_active, total: row.sources_total, unreachable: row.unreachable },
    recipients: { active: row.recipients_active },
    opportunities: {
      open: row.open,
      strong: row.strong,
      closingSoon: row.closing_soon,
      unreported: row.unreported,
      closingSoonDays: s.recheck.deadline_soon_days,
      closingSoonUntil: soonUntil,
    },
    activeRun: active,
    recentRuns: runs,
    nextRun: next ? { at: next.at.toISOString(), overdue: next.overdue, timezone: s.schedule.timezone } : null,
    scheduleEnabled: s.schedule.enabled,
    warnings,
  };
}
