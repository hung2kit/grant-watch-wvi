"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { RelativeTime } from "@/components/relative-time";
import { RunStatusBadge, triggerLabel } from "@/components/run-status";
import { RUN_STARTED_EVENT } from "@/components/shell/run-now-button";
import { PageHeader } from "@/components/shell/topbar";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { ApiClientError, apiFetch } from "@/lib/client-api";
import type { RunSummary, TriageEntry } from "@/lib/db/runs";
import { formatDateTime, formatDuration, formatUsd } from "@/lib/format";
import type { RunRow } from "@/lib/runs";
import type { Settings } from "@/lib/settings";
import { cn } from "@/lib/utils";

interface ListData {
  rows: RunSummary[];
  total: number;
  page: number;
  pageSize: number;
}

interface Detail {
  run: RunRow;
  triage: TriageEntry[];
  triageCounts: Record<TriageEntry["decision"], number>;
}

const POLL_MS = 5_000;

const TRIAGE_TABS: { id: TriageEntry["decision"]; label: string; help: string }[] = [
  { id: "reject", label: "Skipped by AI", help: "Pages the AI decided not to read, with its reason." },
  { id: "filtered", label: "Filtered out", help: "Search results dropped before the AI saw them: homepages, file downloads, contact pages and similar." },
  { id: "read", label: "Chosen to read", help: "Pages the AI picked as likely to list funding opportunities." },
];

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] font-medium text-muted">{label}</dt>
      <dd className="mt-0.5 tabular-nums text-ink">{children}</dd>
    </div>
  );
}

function RunDetail({ id, canCancel, onCancelled }: { id: number; canCancel: boolean; onCancelled?: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TriageEntry["decision"]>("reject");
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    try {
      setDetail(await apiFetch<Detail>(`/api/runs?id=${id}`, { cache: "no-store" }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this run.");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (detail?.run.status !== "running") return;
    const t = setTimeout(load, POLL_MS);
    return () => clearTimeout(t);
  }, [detail, load]);

  async function cancel() {
    if (cancelling) return;
    setCancelling(true);
    try {
      await apiFetch(`/api/runs/${id}/cancel`, { method: "POST" });
      toast.success(`Run ${id} cancelled`, { description: "The worker will stop within a few seconds." });
      await load();
      onCancelled?.();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Could not cancel this run.");
    } finally {
      setCancelling(false);
    }
  }

  if (error) {
    return (
      <div role="alert" className="flex items-center gap-3 text-[13px] text-danger">
        <span className="flex-1">{error}</span>
        <Button size="sm" onClick={() => void load()}>Try again</Button>
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const { run, triage, triageCounts } = detail;
  const cfg = run.config_snapshot as Partial<Settings> | null;
  const shown = triage.filter((t) => t.decision === tab);
  const failed = run.status === "failed";
  const running = run.status === "running";

  return (
    <div className="space-y-5 text-[13px]">
      {running ? (
        <p role="status" className="rounded-md border border-line bg-brand-soft px-3 py-2 text-ink">
          <span className="font-medium">Now: </span>
          {run.progress ||
            (run.heartbeat_at === run.started_at
              ? "Waiting for the worker to pick up this run. Start it with npm run worker if it is not running."
              : "Starting…")}
        </p>
      ) : null}
      {run.error ? (
        <p role={failed ? "alert" : undefined} className={cn("rounded-md border px-3 py-2", failed ? "border-danger/30 bg-danger-bg text-danger" : "border-line bg-canvas text-ink")}>
          {run.error}
        </p>
      ) : null}

      {running && canCancel ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line px-3 py-2">
          <p className="text-muted">This can take a while on large website lists. You can stop it safely.</p>
          <Button size="sm" variant="danger" disabled={cancelling} onClick={() => void cancel()}>
            {cancelling ? "Cancelling…" : "Cancel run"}
          </Button>
        </div>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Fact label="Status"><RunStatusBadge status={run.status} /></Fact>
        <Fact label="Started by">{triggerLabel(run.trigger)}</Fact>
        <Fact label="Started">{formatDateTime(run.started_at)}</Fact>
        <Fact label="Took">{run.finished_at ? formatDuration(run.started_at, run.finished_at) : "Still running"}</Fact>
        <Fact label="Websites searched">{run.sites_scanned ?? "—"}</Fact>
        <Fact label="Pages read">{run.pages_analyzed ?? "—"}</Fact>
        <Fact label="Opportunities found">{run.opportunities_found ?? "—"}</Fact>
        <Fact label="New">{run.opportunities_new ?? "—"}</Fact>
        <Fact label="Email">{run.email_sent_at ? `Sent to ${run.recipients_count} at ${formatDateTime(run.email_sent_at)}` : "Not sent"}</Fact>
        <Fact label="Estimated cost">{formatUsd(run.cost_estimate_usd)}</Fact>
        {run.scheduled_for ? <Fact label="Scheduled for">{formatDateTime(run.scheduled_for)}</Fact> : null}
      </dl>

      <section aria-labelledby="triage-h">
        <h3 id="triage-h" className="mb-2 text-sm font-semibold text-ink">What happened to each search result</h3>
        <div role="tablist" aria-label="Search results by decision" className="mb-2 flex flex-wrap gap-1">
          {TRIAGE_TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn("h-7 rounded-md border px-2.5 text-[13px]", tab === t.id ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink hover:bg-canvas")}
            >
              {t.label} <span className="tabular-nums opacity-80">({triageCounts[t.id]})</span>
            </button>
          ))}
        </div>
        <div role="tabpanel">
          <p className="mb-2 text-muted">{TRIAGE_TABS.find((t) => t.id === tab)!.help}</p>
          {shown.length === 0 ? (
            <p className="text-muted">None in this run.</p>
          ) : (
            <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-md border border-line">
              {shown.map((t) => (
                <li key={t.url} className="px-3 py-2">
                  <a href={t.url} target="_blank" rel="noopener noreferrer" className="block truncate font-medium text-ink hover:underline">
                    {t.title || t.url}
                  </a>
                  <div className="truncate text-[12px] text-muted">{t.url}</div>
                  {t.reason ? <div className="mt-0.5">{t.reason}</div> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="cfg-h">
        <h3 id="cfg-h" className="mb-2 text-sm font-semibold text-ink">Settings used for this run</h3>
        {cfg ? (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <Fact label="Search query"><span className="break-words">{cfg.search?.query ?? "—"}</span></Fact>
              <Fact label="Results per website">{cfg.search?.results_per_site ?? "—"}</Fact>
              <Fact label="Pages per run">{cfg.limits?.max_pages_per_run ?? "—"}</Fact>
              <Fact label="Reading model">{cfg.ai?.model_extract ?? "—"}</Fact>
              <Fact label="Ranking model">{cfg.ai?.model_rank ?? "—"}</Fact>
              <Fact label="Minimum fit to feature">{cfg.scoring?.min_fit_to_feature ?? "—"}</Fact>
            </dl>
            <details className="mt-3">
              <summary className="cursor-pointer text-ink underline underline-offset-2">Show all settings</summary>
              <pre className="mt-2 max-h-72 overflow-auto rounded-md border border-line bg-canvas p-3 text-[12px] leading-relaxed">
                {JSON.stringify(cfg, null, 2)}
              </pre>
            </details>
          </>
        ) : (
          <p className="text-muted">No settings were recorded.</p>
        )}
      </section>
    </div>
  );
}

export function RunsTable({ initial, canCancel }: { initial: ListData; canCancel: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [data, setData] = useState(initial);
  const selected = Number.parseInt(sp.get("id") ?? "", 10) || null;

  useEffect(() => setData(initial), [initial]);

  const refresh = useCallback(async () => {
    try {
      setData(await apiFetch<ListData>(`/api/runs?page=${data.page}&page_size=${data.pageSize}`, { cache: "no-store" }));
    } catch {
      /* the next poll retries */
    }
  }, [data.page, data.pageSize]);

  const anyRunning = data.rows.some((r) => r.status === "running");
  useEffect(() => {
    if (!anyRunning) return;
    const t = setTimeout(refresh, POLL_MS);
    return () => clearTimeout(t);
  }, [anyRunning, data, refresh]);

  useEffect(() => {
    const onStart = () => void refresh();
    window.addEventListener(RUN_STARTED_EVENT, onStart);
    return () => window.removeEventListener(RUN_STARTED_EVENT, onStart);
  }, [refresh]);

  function go(patch: Record<string, string | null>) {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    const s = next.toString();
    router.push(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }

  const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <>
      <PageHeader title="Runs" description="Every time Grant Watch searched the websites we watch, and what it found." />
      <TableWrap>
        {data.rows.length === 0 ? (
          <EmptyState title="No runs yet">Runs start on the schedule, or when an editor clicks Run now.</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Run</Th>
                <Th>Status</Th>
                <Th>Started by</Th>
                <Th>Started</Th>
                <Th>Took</Th>
                <Th className="text-right">Websites</Th>
                <Th className="text-right">Pages read</Th>
                <Th className="text-right">Found</Th>
                <Th className="text-right">New</Th>
                <Th>Email</Th>
                <Th className="text-right">Cost</Th>
                <Th>Progress / notes</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <Tr key={r.id} className="hover:bg-canvas">
                  <Td>
                    <button type="button" onClick={() => go({ id: String(r.id) })} className="font-medium text-ink underline-offset-2 hover:underline">
                      #{r.id}
                    </button>
                  </Td>
                  <Td><RunStatusBadge status={r.status} /></Td>
                  <Td className="max-w-56 truncate">{triggerLabel(r.trigger)}</Td>
                  <Td className="whitespace-nowrap"><RelativeTime value={r.started_at} /></Td>
                  <Td className="whitespace-nowrap">{r.finished_at ? formatDuration(r.started_at, r.finished_at) : "—"}</Td>
                  <Td className="text-right">{r.sites_scanned ?? "—"}</Td>
                  <Td className="text-right">{r.pages_analyzed ?? "—"}</Td>
                  <Td className="text-right">{r.opportunities_found ?? "—"}</Td>
                  <Td className="text-right">{r.opportunities_new ?? "—"}</Td>
                  <Td className="whitespace-nowrap">{r.email_sent_at ? `Sent to ${r.recipients_count}` : <span className="text-muted">Not sent</span>}</Td>
                  <Td className="text-right">{formatUsd(r.cost_estimate_usd)}</Td>
                  <Td
                    className={cn(
                      "max-w-72 truncate",
                      r.status === "failed" ? "text-danger" : r.status === "running" ? "text-ink" : "text-muted",
                    )}
                    title={(r.status === "running" ? r.progress : null) ?? r.error ?? undefined}
                  >
                    {r.status === "running"
                      ? r.progress ||
                        (r.heartbeat_at && r.heartbeat_at === r.started_at
                          ? "Waiting for worker…"
                          : "Starting…")
                      : (r.error ?? "")}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </TableWrap>

      {data.total > data.pageSize ? (
        <nav aria-label="Pagination" className="mt-3 flex items-center justify-end gap-2 text-[13px] text-muted">
          <Button size="sm" disabled={data.page <= 1} onClick={() => go({ page: data.page - 1 <= 1 ? null : String(data.page - 1), id: null })}>
            Previous
          </Button>
          <span className="tabular-nums">Page {data.page} of {lastPage}</span>
          <Button size="sm" disabled={data.page >= lastPage} onClick={() => go({ page: String(data.page + 1), id: null })}>
            Next
          </Button>
        </nav>
      ) : null}

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) go({ id: null });
        }}
        title={selected ? `Run #${selected}` : "Run"}
        className="max-h-[85vh] max-w-3xl overflow-y-auto"
      >
        {selected ? (
          <RunDetail key={selected} id={selected} canCancel={canCancel} onCancelled={() => void refresh()} />
        ) : null}
      </Dialog>
    </>
  );
}
