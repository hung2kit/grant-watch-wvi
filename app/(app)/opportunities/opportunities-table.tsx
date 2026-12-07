"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type ExpandedState } from "@tanstack/react-table";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { DropdownMenu } from "radix-ui";
import { ArrowDown, ArrowUp, ChevronRight, Download, ExternalLink, MoreHorizontal, Search, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shell/topbar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { EmptyState, Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { apiFetch } from "@/lib/client-api";
import type { OpportunityRow } from "@/lib/db/opportunities";
import { fitLevel } from "@/lib/domain/ranking";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ListData {
  rows: OpportunityRow[];
  total: number;
  page: number;
  pageSize: number;
  donors: string[];
  today: string;
}

type Action = "review" | "unreview" | "dismiss" | "undismiss" | "resend";
type SortKey = "fit" | "deadline" | "first_seen" | "name";

const DEFAULT_DIR: Record<SortKey, "asc" | "desc"> = { fit: "desc", deadline: "asc", first_seen: "desc", name: "asc" };
const FILTER_KEYS = ["q", "fit", "donor", "reported", "deadline_from", "deadline_to", "hide_expired", "show_dismissed"] as const;
const SEARCH_DEBOUNCE_MS = 300;

const ACTION_TOAST: Record<Action, string> = {
  review: "Marked as reviewed.",
  unreview: "No longer marked as reviewed.",
  dismiss: "Dismissed. It won't appear in reports.",
  undismiss: "Restored.",
  resend: "It will be included in the next report.",
};

function FitBadge({ score }: { score: number }) {
  return (
    <Badge tone={fitLevel(score)} className="min-w-9 justify-center" title={`Fit score ${score} out of 100`}>
      {score}
    </Badge>
  );
}

function DeadlineCell({ row, today }: { row: OpportunityRow; today: string }) {
  if (row.deadline_norm) {
    const days = differenceInCalendarDays(parseISO(row.deadline_norm), parseISO(today));
    const hint = days < 0 ? "Closed" : days === 0 ? "Closes today" : days === 1 ? "Tomorrow" : `In ${days} days`;
    return (
      <div className="whitespace-nowrap">
        <div>{formatDate(row.deadline_norm)}</div>
        <div className={cn("text-[12px]", days >= 0 && days <= 14 ? "text-warn" : "text-muted")}>{hint}</div>
      </div>
    );
  }
  if (row.deadline) return <span className="line-clamp-2 max-w-40 text-muted">{row.deadline}</span>;
  return <span className="text-muted">—</span>;
}

function StatusCell({ row }: { row: OpportunityRow }) {
  return (
    <div className="flex flex-wrap gap-1">
      {row.dismissed_at ? <Badge>Dismissed</Badge> : null}
      {row.notified_at ? (
        <Badge tone="ok" title={`Reported ${formatDate(row.notified_at)}`}>Reported</Badge>
      ) : row.dismissed_at ? null : (
        <Badge tone="info">In next report</Badge>
      )}
      {row.reviewed_at ? <Badge>Reviewed</Badge> : null}
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <div className="min-w-0">
      <dt className="text-[12px] font-medium text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-ink">{children}</dd>
    </div>
  );
}

function RowDetails({ row }: { row: OpportunityRow }) {
  return (
    <div className="sticky left-0 grid w-[100cqw] gap-4 bg-canvas px-4 py-4 md:grid-cols-[2fr_1fr]">
      <dl className="space-y-3">
        <Detail label="Summary">{row.summary}</Detail>
        <Detail label="Why it fits (or doesn't)">{row.fit_reason}</Detail>
        <Detail label="Who can apply">{row.eligibility}</Detail>
      </dl>
      <dl className="grid grid-cols-2 content-start gap-3">
        <Detail label="Deadline as written">{row.deadline}</Detail>
        <Detail label="Grant value">{row.grant_value}</Detail>
        <Detail label="Sector">{row.sector}</Detail>
        <Detail label="Region">{row.region}</Detail>
        <Detail label="Type">{row.category}</Detail>
        <Detail label="Website">{row.source_name}</Detail>
        <Detail label="First seen">{formatDate(row.first_seen)}</Detail>
        <Detail label="Last updated">{formatDate(row.updated_at)}</Detail>
        <div className="col-span-2 space-y-1">
          <a href={row.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-ink underline underline-offset-2 hover:no-underline">
            Open the opportunity <ExternalLink className="size-3.5" aria-hidden />
          </a>
          {row.page_url && row.page_url !== row.link.split("#")[0] ? (
            <div className="truncate text-[12px] text-muted">
              Found on{" "}
              <a href={row.page_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:no-underline">
                {row.page_url}
              </a>
            </div>
          ) : null}
        </div>
      </dl>
    </div>
  );
}

function RowActions({ row, onAction }: { row: OpportunityRow; onAction: (row: OpportunityRow, a: Action) => void }) {
  const item = "flex w-full cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none data-[highlighted]:bg-canvas data-[disabled]:opacity-50";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${row.opportunity_name}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className="z-50 min-w-56 rounded-md border border-line bg-surface p-1 text-[13px] shadow-[0_10px_30px_rgba(17,24,39,0.14)]">
          <DropdownMenu.Item className={item} onSelect={() => onAction(row, row.reviewed_at ? "unreview" : "review")}>
            {row.reviewed_at ? "Mark as not reviewed" : "Mark as reviewed"}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} disabled={!row.notified_at || !!row.dismissed_at} onSelect={() => onAction(row, "resend")}>
            Include in the next report again
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={cn(item, !row.dismissed_at && "text-danger")} onSelect={() => onAction(row, row.dismissed_at ? "undismiss" : "dismiss")}>
            {row.dismissed_at ? "Restore" : "Dismiss"}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function OpportunitiesTable({ initial, canEdit, invalidFilters }: { initial: ListData; canEdit: boolean; invalidFilters: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const qs = sp.toString();
  const [data, setData] = useState<ListData>(initial);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const [flashed, setFlashed] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState(sp.get("q") ?? "");
  const firstLoad = useRef(true);

  const sort = (["fit", "deadline", "first_seen", "name"].includes(sp.get("sort") ?? "") ? sp.get("sort") : "fit") as SortKey;
  const dir = sp.get("dir") === "asc" || sp.get("dir") === "desc" ? (sp.get("dir") as "asc" | "desc") : DEFAULT_DIR[sort];
  const hideExpired = sp.get("hide_expired") !== "false";
  const showDismissed = sp.get("show_dismissed") === "true";
  const hasFilters = FILTER_KEYS.some((k) => sp.has(k));

  const setParams = useCallback(
    (patch: Record<string, string | null>, resetPage = true) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "") next.delete(k);
        else next.set(k, v);
      }
      if (resetPage) next.delete("page");
      const s = next.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );

  const load = useCallback(async (query: string, signal?: AbortSignal) => {
    setLoading(true);
    try {
      const next = await apiFetch<ListData>(`/api/opportunities${query ? `?${query}` : ""}`, { signal, cache: "no-store" });
      setData(next);
      setLoadError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setLoadError(err instanceof Error ? err.message : "Could not load opportunities.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (firstLoad.current) {
      firstLoad.current = false;
      return;
    }
    const ctl = new AbortController();
    setExpanded({});
    void load(qs, ctl.signal);
    return () => ctl.abort();
  }, [qs, load]);

  useEffect(() => {
    const current = sp.get("q") ?? "";
    if (search.trim() === current) return;
    const t = setTimeout(() => setParams({ q: search.trim() || null }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search, sp, setParams]);

  const flash = useCallback((link: string) => {
    setFlashed((s) => new Set(s).add(link));
    setTimeout(() => setFlashed((s) => {
      const n = new Set(s);
      n.delete(link);
      return n;
    }), 1600);
  }, []);

  const undo = useCallback(
    async (row: OpportunityRow) => {
      try {
        await apiFetch(`/api/opportunities/${encodeURIComponent(row.link)}`, { method: "PATCH", json: { action: "undismiss" } });
        toast.success(ACTION_TOAST.undismiss, { description: row.opportunity_name });
        await load(window.location.search.slice(1));
      } catch (err) {
        toast.error("Could not restore it", { description: err instanceof Error ? err.message : undefined });
      }
    },
    [load],
  );

  const act = useCallback(
    async (row: OpportunityRow, action: Action) => {
      const before = dataRef.current;
      const now = new Date().toISOString();
      const removes = action === "dismiss" && !showDismissed;
      const patch: Partial<OpportunityRow> = {
        review: { reviewed_at: now },
        unreview: { reviewed_at: null },
        dismiss: { dismissed_at: now },
        undismiss: { dismissed_at: null },
        resend: { notified_at: null },
      }[action];
      setData((d) =>
        removes
          ? { ...d, rows: d.rows.filter((r) => r.link !== row.link), total: d.total - 1 }
          : { ...d, rows: d.rows.map((r) => (r.link === row.link ? { ...r, ...patch } : r)) },
      );
      try {
        const saved = await apiFetch<OpportunityRow | null>(`/api/opportunities/${encodeURIComponent(row.link)}`, {
          method: "PATCH",
          json: { action },
        });
        if (saved && !removes) setData((d) => ({ ...d, rows: d.rows.map((r) => (r.link === row.link ? saved : r)) }));
        toast.success(ACTION_TOAST[action], {
          description: row.opportunity_name,
          action: action === "dismiss" ? { label: "Undo", onClick: () => void undo(row) } : undefined,
        });
      } catch (err) {
        setData(before);
        flash(row.link);
        toast.error("That change was not saved", { description: err instanceof Error ? err.message : undefined });
      }
    },
    [showDismissed, flash, undo],
  );

  function clearFilters() {
    setSearch("");
    setParams(Object.fromEntries(FILTER_KEYS.map((k) => [k, null])));
  }

  function sortBy(key: SortKey) {
    const nextDir = key === sort ? (dir === "asc" ? "desc" : "asc") : DEFAULT_DIR[key];
    setParams({ sort: key === "fit" && nextDir === "desc" ? null : key, dir: nextDir === DEFAULT_DIR[key] ? null : nextDir });
  }

  const columns = useMemo<ColumnDef<OpportunityRow>[]>(() => {
    const cols: ColumnDef<OpportunityRow>[] = [
      {
        id: "expand",
        header: () => <span className="sr-only">Details</span>,
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-expanded={row.getIsExpanded()}
            aria-controls={`details-${row.index}`}
            aria-label={`${row.getIsExpanded() ? "Hide" : "Show"} details for ${row.original.opportunity_name}`}
            onClick={row.getToggleExpandedHandler()}
          >
            <ChevronRight
              aria-hidden
              className={cn(
                "size-4 shrink-0 origin-center motion-safe:transition-transform",
                row.getIsExpanded() && "rotate-90",
              )}
            />
          </Button>
        ),
      },
      {
        id: "name",
        header: "Opportunity",
        cell: ({ row: { original: r } }) => (
          <div className="min-w-56 max-w-md">
            <a href={r.link} target="_blank" rel="noopener noreferrer" className="font-medium text-ink hover:underline">
              {r.opportunity_name}
            </a>
            <div className="truncate text-[12px] text-muted">{r.donor ?? r.source_name ?? "Unknown donor"}</div>
          </div>
        ),
      },
      { id: "fit", header: "Fit", cell: ({ row }) => <FitBadge score={row.original.fit_score} /> },
      { id: "deadline", header: "Deadline", cell: ({ row }) => <DeadlineCell row={row.original} today={data.today} /> },
      {
        id: "value",
        header: "Value",
        cell: ({ row }) => <span className="line-clamp-2 max-w-40">{row.original.grant_value ?? <span className="text-muted">—</span>}</span>,
      },
      {
        id: "region",
        header: "Region",
        cell: ({ row }) => <span className="line-clamp-2 max-w-40">{row.original.region ?? <span className="text-muted">—</span>}</span>,
      },
      { id: "first_seen", header: "First seen", cell: ({ row }) => <span className="whitespace-nowrap">{formatDate(row.original.first_seen)}</span> },
      { id: "status", header: "Status", cell: ({ row }) => <StatusCell row={row.original} /> },
    ];
    if (canEdit) {
      cols.push({
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => <RowActions row={row.original} onAction={act} />,
      });
    }
    return cols;
  }, [canEdit, act, data.today]);

  const table = useReactTable({
    data: data.rows,
    columns,
    getRowId: (r) => r.link,
    getCoreRowModel: getCoreRowModel(),
    getRowCanExpand: () => true,
    manualPagination: true,
    manualSorting: true,
    rowCount: data.total,
    state: { expanded, pagination: { pageIndex: data.page - 1, pageSize: data.pageSize } },
    onExpandedChange: setExpanded,
  });

  const sortable = new Set<string>(["name", "fit", "deadline", "first_seen"]);
  const from = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const to = Math.min(data.total, data.page * data.pageSize);
  const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
  const exportQs = (() => {
    const p = new URLSearchParams(qs);
    p.delete("page");
    p.delete("page_size");
    return p.toString();
  })();

  return (
    <>
      <PageHeader
        title="Opportunities"
        description="Everything the runs have found on the websites we watch."
        actions={
          <a href={`/api/opportunities/export${exportQs ? `?${exportQs}` : ""}`} className={buttonVariants({ variant: "secondary" })} download>
            <Download aria-hidden /> Export CSV
          </a>
        }
      />

      <form role="search" className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6" onSubmit={(e) => e.preventDefault()}>
        <div className="sm:col-span-2">
          <Label htmlFor="opp-q" className="mb-1">Search</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input id="opp-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, donor, sector, region…" className="pl-8" />
          </div>
        </div>
        <div>
          <Label htmlFor="opp-fit" className="mb-1">Fit</Label>
          <NativeSelect id="opp-fit" value={sp.get("fit") ?? ""} onChange={(e) => setParams({ fit: e.target.value || null })}>
            <option value="">Any fit</option>
            <option value="high">High (75+)</option>
            <option value="medium">Medium (55–74)</option>
            <option value="low">Low (under 55)</option>
          </NativeSelect>
        </div>
        <div>
          <Label htmlFor="opp-donor" className="mb-1">Donor</Label>
          <NativeSelect id="opp-donor" value={sp.get("donor") ?? ""} onChange={(e) => setParams({ donor: e.target.value || null })}>
            <option value="">All donors</option>
            {data.donors.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </NativeSelect>
        </div>
        <div>
          <Label htmlFor="opp-reported" className="mb-1">Report status</Label>
          <NativeSelect id="opp-reported" value={sp.get("reported") ?? ""} onChange={(e) => setParams({ reported: e.target.value || null })}>
            <option value="">Any</option>
            <option value="no">In next report</option>
            <option value="yes">Already reported</option>
          </NativeSelect>
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1 text-[13px] font-medium text-ink">Deadline between</legend>
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" aria-label="Deadline from" className="min-w-0 flex-1" value={sp.get("deadline_from") ?? ""} onChange={(e) => setParams({ deadline_from: e.target.value || null })} />
            <span className="text-muted">and</span>
            <Input type="date" aria-label="Deadline to" className="min-w-0 flex-1" value={sp.get("deadline_to") ?? ""} onChange={(e) => setParams({ deadline_to: e.target.value || null })} />
          </div>
        </fieldset>
        <div className="flex flex-col justify-end gap-1 text-[13px] sm:col-span-2 lg:col-span-2 xl:col-span-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={hideExpired} onChange={(e) => setParams({ hide_expired: e.target.checked ? null : "false" })} className="size-4 accent-ink" />
            Hide closed
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showDismissed} onChange={(e) => setParams({ show_dismissed: e.target.checked ? "true" : null })} className="size-4 accent-ink" />
            Show dismissed
          </label>
        </div>
        {hasFilters ? (
          <div className="flex items-end">
            <Button variant="ghost" onClick={clearFilters}>
              <X aria-hidden /> Clear filters
            </Button>
          </div>
        ) : null}
      </form>

      {invalidFilters ? (
        <p role="alert" className="mb-3 rounded-md border border-warn/30 bg-warn-bg px-3 py-2 text-[13px] text-warn">
          Some filters in the address were not recognised and have been ignored.
        </p>
      ) : null}
      {loadError ? (
        <div role="alert" className="mb-3 flex items-center gap-3 rounded-md border border-danger/30 bg-danger-bg px-3 py-2 text-[13px] text-danger">
          <span className="flex-1">{loadError}</span>
          <Button size="sm" onClick={() => void load(qs)}>Try again</Button>
        </div>
      ) : null}

      <TableWrap aria-busy={loading} className="@container">
        {data.rows.length === 0 ? (
          hasFilters ? (
            <EmptyState title="No opportunities match these filters" action={<Button onClick={clearFilters}>Clear filters</Button>}>
              Try a wider deadline range, or include closed and dismissed opportunities.
            </EmptyState>
          ) : (
            <EmptyState title="No opportunities yet">
              Opportunities appear here after a run reads the websites we watch. The dashboard shows when the next run is due.
            </EmptyState>
          )
        ) : (
          <Table>
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h) => {
                    const id = h.column.id;
                    const active = id === sort;
                    const label = flexRender(h.column.columnDef.header, h.getContext());
                    return (
                      <Th key={h.id} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined} className={cn((id === "expand" || id === "actions") && "w-10 px-1")}>
                        {sortable.has(id) ? (
                          <button type="button" onClick={() => sortBy(id as SortKey)} className="inline-flex items-center gap-1 rounded-sm hover:underline">
                            {label}
                            {active ? dir === "asc" ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden /> : null}
                          </button>
                        ) : (
                          label
                        )}
                      </Th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody className={cn(loading && "opacity-60")}>
              {table.getRowModel().rows.map((row) => (
                <Fragment key={row.id}>
                  <Tr className={cn("hover:bg-canvas", flashed.has(row.id) && "bg-danger-bg", row.original.dismissed_at && "text-muted")}>
                    {row.getVisibleCells().map((cell) => (
                      <Td key={cell.id} className={cn((cell.column.id === "expand" || cell.column.id === "actions") && "w-10 px-1", row.getIsExpanded() && "border-b-0")}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </Td>
                    ))}
                  </Tr>
                  {row.getIsExpanded() ? (
                    <tr id={`details-${row.index}`}>
                      <td colSpan={row.getVisibleCells().length} className="border-b border-line p-0 text-[13px]">
                        <RowDetails row={row.original} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </Table>
        )}
      </TableWrap>

      <nav aria-label="Pagination" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
        <span className="tabular-nums" aria-live="polite">
          {loading ? "Loading…" : data.total === 0 ? "No results" : `${from}–${to} of ${data.total}`}
        </span>
        <div className="flex items-center gap-2">
          <label htmlFor="opp-size">Rows per page</label>
          <NativeSelect id="opp-size" className="w-20" value={String(data.pageSize)} onChange={(e) => setParams({ page_size: e.target.value === "25" ? null : e.target.value })}>
            <option value="25">25</option>
            <option value="50">50</option>
            <option value="100">100</option>
          </NativeSelect>
          <Button size="sm" disabled={data.page <= 1 || loading} onClick={() => setParams({ page: data.page - 1 <= 1 ? null : String(data.page - 1) }, false)}>
            Previous
          </Button>
          <span className="tabular-nums">Page {data.page} of {lastPage}</span>
          <Button size="sm" disabled={data.page >= lastPage || loading} onClick={() => setParams({ page: String(data.page + 1) }, false)}>
            Next
          </Button>
        </div>
      </nav>
    </>
  );
}
