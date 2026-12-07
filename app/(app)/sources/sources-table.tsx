"use client";

import { useId, useRef, useState } from "react";
import { ExternalLink, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shell/topbar";
import { RelativeTime } from "@/components/relative-time";
import { useOptimisticList } from "@/components/use-optimistic-list";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { EmptyState, Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { ApiClientError, apiFetch } from "@/lib/client-api";
import { parseCsv, pickNameUrl } from "@/lib/csv";
import type { SourceRow } from "@/lib/db/sources";
import { cn } from "@/lib/utils";

const byName = (a: SourceRow, b: SourceRow) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id;

type Draft = { name: string; url: string; note: string };
const EMPTY: Draft = { name: "", url: "", note: "" };

function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function SourcesTable({ initial, canEdit }: { initial: SourceRow[]; canEdit: boolean }) {
  const { rows, flashed, create, update, remove, replace } = useOptimisticList(initial, "/api/sources", byName);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [togglingAll, setTogglingAll] = useState(false);
  const [toDelete, setToDelete] = useState<SourceRow | null>(null);
  const formId = useId();
  const fileRef = useRef<HTMLInputElement>(null);

  function startAdd() {
    setEditing("new");
    setDraft(EMPTY);
    setErrors({});
  }
  function startEdit(r: SourceRow) {
    setEditing(r.id);
    setDraft({ name: r.name, url: r.url, note: r.note ?? "" });
    setErrors({});
  }
  function cancel() {
    setEditing(null);
    setErrors({});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const local: Record<string, string> = {};
    if (!draft.name.trim()) local.name = "Give the website a name.";
    if (!/^https:\/\/[^/\s]+\.[^/\s]+/i.test(draft.url.trim()))
      local.url = "Use a full address starting with https://, for example https://donor.org/grants.";
    if (Object.keys(local).length) return setErrors(local);

    setSaving(true);
    const payload = { name: draft.name.trim(), url: draft.url.trim(), note: draft.note.trim() || null };
    const editingId = editing;
    setEditing(null);
    const res =
      editingId === "new"
        ? await create(
            payload,
            {
              ...payload,
              domain: domainOf(payload.url),
              active: true,
              last_ok_at: null,
              opportunity_count: 0,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              updated_by: null,
            },
            `Now watching ${payload.name}.`,
          )
        : await update(editingId as number, payload, "Website updated.");
    setSaving(false);
    if (!res.ok && res.fields) {
      setEditing(editingId);
      setDraft(draft);
      setErrors(res.fields);
    }
  }

  async function onImportFile(file: File) {
    setImporting(true);
    try {
      const text = await file.text();
      const { headers, rows: csvRows } = parseCsv(text);
      if (!headers.length) {
        toast.error("That CSV looks empty.");
        return;
      }
      const mapped: { name: string; url: string }[] = [];
      const bad: string[] = [];
      csvRows.forEach((row, i) => {
        const picked = pickNameUrl(row);
        if (!picked) return;
        if (!picked.url) {
          bad.push(`Row ${i + 2}: need a url.`);
          return;
        }
        if (!/^https:\/\//i.test(picked.url)) {
          bad.push(`Row ${i + 2}: url must start with https://`);
          return;
        }
        if (!picked.name) {
          bad.push(`Row ${i + 2}: could not derive a name from the url.`);
          return;
        }
        mapped.push(picked);
      });
      if (mapped.length === 0) {
        toast.error(
          bad[0] ??
            "No rows found. Use a header row with url (name is optional — domain is used if missing).",
        );
        return;
      }
      const result = await apiFetch<{
        created: SourceRow[];
        skipped: { name: string; url: string; reason: string }[];
        all: SourceRow[];
      }>("/api/sources/import", { method: "POST", json: { rows: mapped } });
      replace(result.all);
      const parts = [`Imported ${result.created.length}`];
      if (result.skipped.length) parts.push(`skipped ${result.skipped.length} duplicate${result.skipped.length === 1 ? "" : "s"}`);
      if (bad.length) parts.push(`${bad.length} row${bad.length === 1 ? "" : "s"} ignored`);
      toast.success(parts.join(", ") + ".");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Could not import that CSV.");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const activeCount = rows.filter((r) => r.active).length;
  const showForm = editing !== null;
  const allOn = rows.length > 0 && activeCount === rows.length;
  const allOff = rows.length > 0 && activeCount === 0;

  async function setAllActive(active: boolean) {
    if (togglingAll || rows.length === 0) return;
    setTogglingAll(true);
    const previous = rows;
    replace(rows.map((r) => ({ ...r, active })));
    try {
      const result = await apiFetch<{ updated: number; all: SourceRow[] }>("/api/sources/bulk-active", {
        method: "POST",
        json: { active },
      });
      replace(result.all);
      toast.success(
        active
          ? result.updated
            ? `Turned on ${result.updated} website${result.updated === 1 ? "" : "s"}.`
            : "All websites were already on."
          : result.updated
            ? `Turned off ${result.updated} website${result.updated === 1 ? "" : "s"}.`
            : "All websites were already off.",
      );
    } catch (err) {
      replace(previous);
      toast.error(err instanceof ApiClientError ? err.message : "Could not update websites.");
    } finally {
      setTogglingAll(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Websites we watch"
        description={`${rows.length} website${rows.length === 1 ? "" : "s"}, ${activeCount} active. Each active website is searched for funding pages on every run.`}
        actions={
          canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onImportFile(f);
                }}
              />
              {rows.length > 0 ? (
                <>
                  <Button disabled={togglingAll || allOn} onClick={() => void setAllActive(true)}>
                    Turn all on
                  </Button>
                  <Button disabled={togglingAll || allOff} onClick={() => void setAllActive(false)}>
                    Turn all off
                  </Button>
                </>
              ) : null}
              <Button disabled={importing} onClick={() => fileRef.current?.click()}>
                <Upload aria-hidden /> {importing ? "Importing…" : "Import CSV"}
              </Button>
              <Button variant="primary" onClick={startAdd} disabled={editing === "new"}>
                <Plus aria-hidden /> Add website
              </Button>
            </div>
          ) : null
        }
      />

      {showForm ? (
        <Card className="mb-4">
          <CardBody>
            <form id={formId} onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_1fr_auto]">
              <div>
                <Label htmlFor={`${formId}-name`} className="mb-1">
                  Name
                </Label>
                <Input
                  id={`${formId}-name`}
                  autoFocus
                  placeholder="e.g. EU Funding & Tenders"
                  value={draft.name}
                  aria-invalid={!!errors.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && cancel()}
                />
                <FieldError>{errors.name}</FieldError>
              </div>
              <div>
                <Label htmlFor={`${formId}-url`} className="mb-1">
                  Address
                </Label>
                <Input
                  id={`${formId}-url`}
                  placeholder="https://donor.org/funding-opportunities"
                  inputMode="url"
                  value={draft.url}
                  aria-invalid={!!errors.url}
                  onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && cancel()}
                />
                <FieldError>{errors.url}</FieldError>
              </div>
              <div>
                <Label htmlFor={`${formId}-note`} className="mb-1">
                  Note
                </Label>
                <Input
                  id={`${formId}-note`}
                  placeholder="Optional"
                  value={draft.note}
                  onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && cancel()}
                />
              </div>
              <div className="flex items-end justify-end gap-1.5">
                <Button size="sm" onClick={cancel}>
                  Cancel
                </Button>
                <Button size="sm" variant="primary" type="submit" form={formId} disabled={saving}>
                  {editing === "new" ? "Add website" : "Save"}
                </Button>
              </div>
            </form>
            {editing === "new" ? (
              <p className="mt-2 text-[12px] text-muted">
                CSV import needs <span className="font-mono">url</span> (or address).{" "}
                <span className="font-mono">name</span> is optional — if blank, the domain is used
                (without .com / .uk / .vn).
              </p>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {rows.length === 0 && !showForm ? (
        <TableWrap>
          <EmptyState
            title="No websites yet"
            action={
              canEdit ? (
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => fileRef.current?.click()}>
                    <Upload aria-hidden /> Import CSV
                  </Button>
                  <Button variant="primary" onClick={startAdd}>
                    <Plus aria-hidden /> Add your first website
                  </Button>
                </div>
              ) : null
            }
          >
            Add the page where a donor lists its open calls — for example{" "}
            <span className="font-mono text-[12px]">https://donor.org/grants</span> — not the donor&apos;s homepage. Or
            import a CSV with a <span className="font-mono">url</span> column (name optional).
          </EmptyState>
        </TableWrap>
      ) : rows.length > 0 ? (
        <TableWrap>
          <Table className="table-fixed">
            <thead>
              <tr>
                <Th className="w-12 text-right">#</Th>
                <Th className="w-[20%]">Name</Th>
                <Th className="w-[28%]">Address</Th>
                <Th className="w-16">Active</Th>
                <Th className="hidden w-32 md:table-cell">Last fetch</Th>
                <Th className="hidden w-20 text-right lg:table-cell">Opps</Th>
                <Th className="hidden w-[18%] xl:table-cell">Note</Th>
                <Th className="w-20">
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <Tr key={r.id} className={cn(flashed.has(r.id) && "bg-danger-bg", r.id < 0 && "opacity-60")}>
                  <Td className="text-right tabular-nums text-muted">{i + 1}</Td>
                  <Td className="max-w-0 truncate font-medium" title={r.name}>
                    {r.name}
                  </Td>
                  <Td className="max-w-0">
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex max-w-full items-center gap-1 text-ink hover:underline"
                      title={r.url}
                    >
                      <span className="truncate">{r.url.replace(/^https:\/\//, "")}</span>
                      <ExternalLink className="size-3 shrink-0 text-muted" aria-hidden />
                    </a>
                  </Td>
                  <Td>
                    <Switch
                      checked={r.active}
                      disabled={!canEdit || r.id < 0}
                      aria-label={`${r.active ? "Stop" : "Start"} watching ${r.name}`}
                      onCheckedChange={(v) =>
                        update(r.id, { active: v }, v ? `Watching ${r.name} again.` : `Paused ${r.name}.`)
                      }
                    />
                  </Td>
                  <Td className="hidden text-muted md:table-cell">
                    <RelativeTime value={r.last_ok_at} />
                  </Td>
                  <Td className="hidden text-right lg:table-cell">{r.opportunity_count}</Td>
                  <Td className="hidden max-w-0 truncate text-muted xl:table-cell" title={r.note ?? undefined}>
                    {r.note || "—"}
                  </Td>
                  <Td className="text-right">
                    {canEdit ? (
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Edit ${r.name}`}
                          disabled={r.id < 0}
                          onClick={() => startEdit(r)}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${r.name}`}
                          disabled={r.id < 0}
                          onClick={() => setToDelete(r)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      ) : null}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete?.name ?? "website"}?`}
        description="It will no longer be searched. Opportunities already found from it stay in the list. To stop watching it temporarily, switch it off instead."
        confirmLabel="Delete website"
        destructive
        onConfirm={() => {
          if (toDelete) void remove(toDelete.id, `Deleted ${toDelete.name}.`);
          setToDelete(null);
        }}
      />
    </>
  );
}
