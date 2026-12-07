"use client";

import { Fragment, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { ChevronRight, X } from "lucide-react";
import { PageHeader } from "@/components/shell/topbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { EmptyState, Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import type { AuditRow } from "@/lib/db/audit";
import { diffJson } from "@/lib/domain/diff";
import { cn } from "@/lib/utils";

interface ListData {
  rows: AuditRow[];
  total: number;
  actors: string[];
  page: number;
  pageSize: number;
}

const ENTITY_LABEL: Record<string, string> = {
  source: "Website",
  recipient: "Recipient",
  settings: "Settings",
  opportunity: "Opportunity",
  email_template: "Email template",
  smtp_settings: "SMTP setting",
  user: "User",
};

const FILTERS = ["entity", "actor", "from", "to"] as const;

function describeTarget(r: AuditRow): string {
  const obj = (r.after ?? r.before) as Record<string, unknown> | null;
  if (r.entity === "source") return String(obj?.name ?? `#${r.entity_id}`);
  if (r.entity === "recipient") return String(obj?.email ?? `#${r.entity_id}`);
  if (r.entity === "settings") return "Settings";
  return r.entity_id ?? "";
}

function Value({ v }: { v: unknown }) {
  if (v === null || v === undefined) return <span className="text-muted">(empty)</span>;
  const s = typeof v === "string" ? v : JSON.stringify(v, null, 2);
  return <span className="block max-h-40 overflow-auto whitespace-pre-wrap break-words">{s}</span>;
}

function Changes({ row }: { row: AuditRow }) {
  const changes = diffJson(row.before, row.after);
  if (changes.length === 0) return <p className="px-4 py-3 text-muted">No field values changed.</p>;
  return (
    <div className="sticky left-0 w-[100cqw] bg-canvas px-4 py-3">
      <table className="w-full table-fixed border-collapse text-[13px]">
        <thead>
          <tr className="text-left text-[12px] text-muted">
            <th scope="col" className="w-1/4 pb-1 pr-3 font-medium">Field</th>
            <th scope="col" className="pb-1 pr-3 font-medium">Before</th>
            <th scope="col" className="pb-1 font-medium">After</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((c) => (
            <tr key={c.path} className="align-top">
              <td className="break-words border-t border-line py-1.5 pr-3 font-mono text-[12px]">{c.path}</td>
              <td className="border-t border-line bg-danger-bg/60 py-1.5 pr-3"><Value v={c.before} /></td>
              <td className="border-t border-line bg-fit-high-bg/60 py-1.5"><Value v={c.after} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AuditTable({ initial, timezone }: { initial: ListData; timezone: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [open, setOpen] = useState<Set<number>>(new Set());
  const data = initial;

  useEffect(() => setOpen(new Set()), [initial]);

  function setParams(patch: Record<string, string | null>, resetPage = true) {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (resetPage) next.delete("page");
    const s = next.toString();
    router.push(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }

  function toggle(id: number) {
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  const hasFilters = FILTERS.some((k) => sp.has(k));
  const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <>
      <PageHeader title="Audit log" description={`Every change made in Grant Watch, newest first. Times are in ${timezone.replace(/_/g, " ")}.`} />

      <form className="mb-3 flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()}>
        <div className="w-40">
          <Label htmlFor="audit-entity" className="mb-1">What changed</Label>
          <NativeSelect id="audit-entity" value={sp.get("entity") ?? ""} onChange={(e) => setParams({ entity: e.target.value || null })}>
            <option value="">Everything</option>
            {Object.entries(ENTITY_LABEL).map(([v, l]) => (
              <option key={v} value={v}>{l}s</option>
            ))}
          </NativeSelect>
        </div>
        <div className="w-56">
          <Label htmlFor="audit-actor" className="mb-1">Changed by</Label>
          <NativeSelect id="audit-actor" value={sp.get("actor") ?? ""} onChange={(e) => setParams({ actor: e.target.value || null })}>
            <option value="">Anyone</option>
            {data.actors.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </NativeSelect>
        </div>
        <fieldset className="flex items-end gap-2">
          <legend className="mb-1 text-[13px] font-medium text-ink">Between</legend>
          <Input type="date" aria-label="From date" className="w-36" value={sp.get("from") ?? ""} onChange={(e) => setParams({ from: e.target.value || null })} />
          <span className="pb-1.5 text-muted">and</span>
          <Input type="date" aria-label="To date" className="w-36" value={sp.get("to") ?? ""} onChange={(e) => setParams({ to: e.target.value || null })} />
        </fieldset>
        {hasFilters ? (
          <Button variant="ghost" onClick={() => setParams(Object.fromEntries(FILTERS.map((k) => [k, null])))}>
            <X aria-hidden /> Clear filters
          </Button>
        ) : null}
      </form>

      <TableWrap className="@container">
        {data.rows.length === 0 ? (
          <EmptyState title={hasFilters ? "No changes match these filters" : "No changes recorded yet"}>
            {hasFilters ? "Try a wider date range or clear the filters." : "Changes to websites, recipients, settings and opportunities appear here."}
          </EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th className="w-10 px-1"><span className="sr-only">Details</span></Th>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>What</Th>
                <Th>Action</Th>
                <Th>Changes</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => {
                const isOpen = open.has(r.id);
                const n = diffJson(r.before, r.after).length;
                return (
                  <Fragment key={r.id}>
                    <Tr className="hover:bg-canvas">
                      <Td className={cn("w-10 px-1", isOpen && "border-b-0")}>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-expanded={isOpen}
                          aria-controls={`audit-${r.id}`}
                          aria-label={`${isOpen ? "Hide" : "Show"} changes`}
                          onClick={() => toggle(r.id)}
                        >
                          <ChevronRight
                            aria-hidden
                            className={cn(
                              "size-4 shrink-0 origin-center motion-safe:transition-transform",
                              isOpen && "rotate-90",
                            )}
                          />
                        </Button>
                      </Td>
                      <Td className={cn("whitespace-nowrap", isOpen && "border-b-0")}>
                        {formatInTimeZone(r.at, timezone, "dd MMM yyyy, HH:mm")}
                      </Td>
                      <Td className={cn("max-w-56 truncate", isOpen && "border-b-0")}>{r.actor}</Td>
                      <Td className={cn("max-w-80", isOpen && "border-b-0")}>
                        <span className="text-muted">{ENTITY_LABEL[r.entity] ?? r.entity}</span>{" "}
                        <span className="break-all">{describeTarget(r)}</span>
                      </Td>
                      <Td className={cn(isOpen && "border-b-0")}>
                        <Badge tone={r.action === "delete" || r.action === "dismiss" ? "danger" : r.action === "create" ? "ok" : "neutral"}>{r.action}</Badge>
                      </Td>
                      <Td className={cn("whitespace-nowrap text-muted", isOpen && "border-b-0")}>
                        {n === 1 ? "1 field" : `${n} fields`}
                      </Td>
                    </Tr>
                    {isOpen ? (
                      <tr id={`audit-${r.id}`}>
                        <td colSpan={6} className="border-b border-line p-0">
                          <Changes row={r} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </Table>
        )}
      </TableWrap>

      {data.total > data.pageSize ? (
        <nav aria-label="Pagination" className="mt-3 flex items-center justify-end gap-2 text-[13px] text-muted">
          <Button size="sm" disabled={data.page <= 1} onClick={() => setParams({ page: data.page - 1 <= 1 ? null : String(data.page - 1) }, false)}>
            Previous
          </Button>
          <span className="tabular-nums">Page {data.page} of {lastPage}</span>
          <Button size="sm" disabled={data.page >= lastPage} onClick={() => setParams({ page: String(data.page + 1) }, false)}>
            Next
          </Button>
        </nav>
      ) : null}
    </>
  );
}
