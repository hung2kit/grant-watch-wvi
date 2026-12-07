"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { RelativeTime } from "@/components/relative-time";
import { RunStatusBadge, triggerLabel } from "@/components/run-status";
import { RUN_STARTED_EVENT } from "@/components/shell/run-now-button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { apiFetch } from "@/lib/client-api";
import type { DashboardStats } from "@/lib/db/stats";
import { formatDuration, formatUsd } from "@/lib/format";

const IDLE_POLL_MS = 60_000;
const ACTIVE_POLL_MS = 5_000;
/** After Run now, poll quickly for this long even before the run shows up. */
const EXPECT_RUN_MS = 60_000;

function Tile({ label, value, hint, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; href?: string }) {
  const body = (
    <>
      <p className="text-[12px] font-medium text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-[12px] text-muted">{hint}</p> : null}
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-md border border-line bg-surface px-4 py-3 hover:border-ink/30">
      {body}
    </Link>
  ) : (
    <div className="rounded-md border border-line bg-surface px-4 py-3">{body}</div>
  );
}

export function Dashboard({ initial }: { initial: DashboardStats }) {
  const [stats, setStats] = useState(initial);
  const [stale, setStale] = useState(false);
  const expectUntil = useRef(0);

  const refresh = useCallback(async () => {
    try {
      setStats(await apiFetch<DashboardStats>("/api/stats", { cache: "no-store" }));
      setStale(false);
    } catch {
      setStale(true);
    }
  }, []);

  const fast = stats.activeRun !== null || Date.now() < expectUntil.current;
  useEffect(() => {
    const t = setTimeout(refresh, fast ? ACTIVE_POLL_MS : IDLE_POLL_MS);
    return () => clearTimeout(t);
  }, [stats, fast, refresh]);

  useEffect(() => {
    const onStart = () => {
      expectUntil.current = Date.now() + EXPECT_RUN_MS;
      void refresh();
    };
    window.addEventListener(RUN_STARTED_EVENT, onStart);
    return () => window.removeEventListener(RUN_STARTED_EVENT, onStart);
  }, [refresh]);

  const { opportunities: o, sources, nextRun, activeRun } = stats;

  return (
    <div className="space-y-5">
      {stats.warnings.length ? (
        <ul className="space-y-2" aria-label="Things that need attention">
          {stats.warnings.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-warn/30 bg-warn-bg px-3 py-2 text-[13px] text-warn">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 break-words">{w.message}</span>
              <Link href={w.href} className="inline-flex items-center gap-1 font-medium underline underline-offset-2 hover:no-underline">
                {w.action}
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {activeRun ? (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-surface px-3 py-2 text-[13px]">
          <Loader2 className="size-4 shrink-0 text-ink motion-safe:animate-spin" aria-hidden />
          <span className="font-medium text-ink">Run {activeRun.id} is in progress.</span>
          <span className="min-w-0 flex-1 truncate text-muted" title={activeRun.progress ?? undefined}>
            {activeRun.progress || `${triggerLabel(activeRun.trigger)}, started`}{" "}
            {!activeRun.progress ? <RelativeTime value={activeRun.started_at} /> : null}
            {activeRun.progress ? null : "."}
          </span>
          <Link href={`/runs?id=${activeRun.id}`} className="ml-auto font-medium text-ink underline underline-offset-2 hover:no-underline">
            Details / Cancel
          </Link>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Tile label="Open opportunities" value={o.open} href="/opportunities" />
        <Tile label="Strong matches" value={o.strong} hint="Fit 75 or higher" href="/opportunities?fit=high" />
        <Tile label="Closing soon" value={o.closingSoon} hint={`Within ${o.closingSoonDays} days`} href={`/opportunities?sort=deadline&deadline_to=${o.closingSoonUntil}`} />
        <Tile label="Waiting for the next report" value={o.unreported} href="/opportunities?reported=no" />
        <Tile label="Websites we watch" value={sources.active} hint={sources.total > sources.active ? `${sources.total - sources.active} paused` : undefined} href="/sources" />
        <Tile
          label="Next run"
          value={
            nextRun ? (
              <span className="text-base" suppressHydrationWarning>
                {nextRun.overdue ? "Starting shortly" : formatInTimeZone(nextRun.at, nextRun.timezone, "dd MMM, HH:mm")}
              </span>
            ) : (
              <span className="text-base">Not scheduled</span>
            )
          }
          hint={nextRun ? nextRun.timezone.replace(/_/g, " ") : "Schedule is off"}
          href="/schedule"
        />
      </div>

      <Card>
        <CardHeader
          title="Recent runs"
          description={stale ? "Could not refresh. Showing the last figures received." : undefined}
          actions={
            <Link href="/runs" className="text-[13px] font-medium text-ink underline underline-offset-2 hover:no-underline">
              All runs
            </Link>
          }
        />
        {stats.recentRuns.length === 0 ? (
          <EmptyState title="No runs yet">
            The first scheduled run will appear here. Editors can start one now with Run now at the top of the page.
          </EmptyState>
        ) : (
          <TableWrap className="rounded-none border-0">
            <Table>
              <thead>
                <tr>
                  <Th>Run</Th>
                  <Th>Status</Th>
                  <Th>Started</Th>
                  <Th>Took</Th>
                  <Th className="text-right">Pages read</Th>
                  <Th className="text-right">New</Th>
                  <Th>Email</Th>
                  <Th className="text-right">Cost</Th>
                </tr>
              </thead>
              <tbody>
                {stats.recentRuns.map((r) => (
                  <Tr key={r.id} className="hover:bg-canvas">
                    <Td>
                      <Link href={`/runs?id=${r.id}`} className="font-medium text-ink underline-offset-2 hover:underline">
                        #{r.id}
                      </Link>
                      <span className="ml-2 text-muted">{triggerLabel(r.trigger)}</span>
                    </Td>
                    <Td>
                      <RunStatusBadge status={r.status} />
                    </Td>
                    <Td>
                      <RelativeTime value={r.started_at} />
                    </Td>
                    <Td>{r.finished_at ? formatDuration(r.started_at, r.finished_at) : "—"}</Td>
                    <Td className="text-right">{r.pages_analyzed ?? "—"}</Td>
                    <Td className="text-right">{r.opportunities_new ?? "—"}</Td>
                    <Td>{r.email_sent_at ? `Sent to ${r.recipients_count}` : <span className="text-muted">Not sent</span>}</Td>
                    <Td className="text-right">{formatUsd(r.cost_estimate_usd)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}
