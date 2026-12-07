"use client";

import { useId, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/shell/topbar";
import { useOptimisticList } from "@/components/use-optimistic-list";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { FieldError, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { EmptyState, Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import type { RecipientRow } from "@/lib/db/sources";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const byEmail = (a: RecipientRow, b: RecipientRow) => a.email.localeCompare(b.email) || a.id - b.id;
type Draft = { email: string; name: string };

export function RecipientsTable({ initial, canEdit }: { initial: RecipientRow[]; canEdit: boolean }) {
  const { rows, flashed, create, update, remove } = useOptimisticList(initial, "/api/recipients", byEmail);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>({ email: "", name: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toDelete, setToDelete] = useState<RecipientRow | null>(null);
  const formId = useId();

  const activeCount = rows.filter((r) => r.active).length;
  const isLastActive = (r: RecipientRow) => r.active && activeCount === 1;
  const lastActiveHint = "This is the only active recipient. Add or activate another one first.";

  function startAdd() {
    setEditing("new");
    setDraft({ email: "", name: "" });
    setErrors({});
  }
  function cancel() {
    setEditing(null);
    setErrors({});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const email = draft.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErrors({ email: "Enter a valid email address." });
    const payload = { email, name: draft.name.trim() || null };
    const editingId = editing;
    setEditing(null);
    const res =
      editingId === "new"
        ? await create(
            payload,
            { ...payload, active: true, created_at: new Date().toISOString(), created_by: null },
            `${email} will receive reports.`,
          )
        : await update(editingId as number, payload, "Recipient updated.");
    if (!res.ok && res.fields) {
      setEditing(editingId);
      setDraft(draft);
      setErrors(res.fields);
    }
  }

  function editorRow(key: string) {
    return (
      <Tr key={key} className="bg-header">
        <Td className="align-top">
          <Input
            form={formId}
            autoFocus
            type="email"
            aria-label="Email"
            placeholder="name@organisation.org"
            value={draft.email}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? `${formId}-email` : undefined}
            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            onKeyDown={(e) => e.key === "Escape" && cancel()}
          />
          <FieldError id={`${formId}-email`}>{errors.email}</FieldError>
        </Td>
        <Td className="align-top">
          <Input
            form={formId}
            aria-label="Name"
            placeholder="Optional"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={(e) => e.key === "Escape" && cancel()}
          />
        </Td>
        <Td colSpan={2} />
        <Td className="whitespace-nowrap text-right align-top">
          <div className="flex justify-end gap-1.5">
            <Button size="sm" onClick={cancel}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" form={formId}>
              {editing === "new" ? "Add recipient" : "Save"}
            </Button>
          </div>
        </Td>
      </Tr>
    );
  }

  return (
    <>
      <PageHeader
        title="Recipients"
        description="Everyone here receives the funding report by email after each run."
        actions={
          canEdit && rows.length > 0 ? (
            <Button variant="primary" onClick={startAdd} disabled={editing === "new"}>
              <Plus aria-hidden /> Add recipient
            </Button>
          ) : null
        }
      />
      <form id={formId} onSubmit={submit} noValidate className="hidden" />

      {rows.length > 0 && activeCount === 0 ? (
        <p role="status" className="mb-3 rounded-md border border-line bg-warn-bg px-3 py-2 text-[13px] text-warn">
          No recipient is active, so reports will not be sent. Switch on at least one recipient.
        </p>
      ) : null}

      {rows.length === 0 && editing !== "new" ? (
        <TableWrap>
          <EmptyState
            title="No recipients yet"
            action={
              canEdit ? (
                <Button variant="primary" onClick={startAdd}>
                  <Plus aria-hidden /> Add a recipient
                </Button>
              ) : null
            }
          >
            Reports are only sent when at least one recipient is active. Add the grants team&apos;s shared mailbox or
            individual addresses.
          </EmptyState>
        </TableWrap>
      ) : (
        <TableWrap>
          <Table className="min-w-[720px]">
            <thead>
              <tr>
                <Th>Email</Th>
                <Th>Name</Th>
                <Th className="w-20">Active</Th>
                <Th className="w-32">Added</Th>
                <Th className="w-28">
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {editing === "new" ? editorRow("new") : null}
              {rows.map((r) =>
                editing === r.id ? (
                  editorRow(String(r.id))
                ) : (
                  <Tr key={r.id} className={cn(flashed.has(r.id) && "bg-danger-bg", r.id < 0 && "opacity-60")}>
                    <Td className="font-medium">{r.email}</Td>
                    <Td>{r.name || <span className="text-muted">—</span>}</Td>
                    <Td>
                      <Switch
                        checked={r.active}
                        disabled={!canEdit || r.id < 0}
                        aria-label={`${r.active ? "Stop" : "Start"} sending reports to ${r.email}`}
                        title={isLastActive(r) ? lastActiveHint : undefined}
                        onCheckedChange={(v) =>
                          update(r.id, { active: v }, v ? `${r.email} will receive reports.` : `${r.email} paused.`)
                        }
                      />
                    </Td>
                    <Td className="text-muted">{formatDate(r.created_at)}</Td>
                    <Td className="text-right">
                      {canEdit ? (
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${r.email}`}
                            disabled={r.id < 0}
                            onClick={() => {
                              setEditing(r.id);
                              setDraft({ email: r.email, name: r.name ?? "" });
                              setErrors({});
                            }}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${r.email}`}
                            disabled={r.id < 0}
                            onClick={() => setToDelete(r)}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      ) : null}
                    </Td>
                  </Tr>
                ),
              )}
            </tbody>
          </Table>
        </TableWrap>
      )}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Remove ${toDelete?.email ?? "recipient"}?`}
        description="They will stop receiving reports. To pause them temporarily, switch them off instead."
        confirmLabel="Remove recipient"
        destructive
        onConfirm={() => {
          if (toDelete) void remove(toDelete.id, `Removed ${toDelete.email}.`);
          setToDelete(null);
        }}
      />
    </>
  );
}
