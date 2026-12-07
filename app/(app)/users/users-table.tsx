"use client";

import { useId, useState } from "react";
import { KeyRound, Pencil, Plus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { RelativeTime } from "@/components/relative-time";
import { PageHeader } from "@/components/shell/topbar";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError, FieldHint, Input, Label, NativeSelect } from "@/components/ui/input";
import { EmptyState, Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import type { Role } from "@/lib/auth";
import { ApiClientError, apiFetch } from "@/lib/client-api";
import type { UserRow } from "@/lib/db/users";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const ROLE_TONE: Record<Role, BadgeTone> = {
  viewer: "neutral",
  editor: "info",
  admin: "ok",
};

const ROLE_HELP: Record<Role, string> = {
  viewer: "Can browse opportunities, runs and settings, but cannot change them.",
  editor: "Can manage websites, recipients, schedule and settings, and start runs.",
  admin: "Everything an editor can do, plus users, email template and the audit log.",
};

type CreateDraft = { username: string; email: string; name: string; password: string; role: Role };
type EditDraft = { name: string };
type PasswordDraft = { password: string; confirm: string };

const EMPTY_CREATE: CreateDraft = { username: "", email: "", name: "", password: "", role: "editor" };

export function UsersTable({ initial, currentUserId }: { initial: UserRow[]; currentUserId: number }) {
  const [rows, setRows] = useState(initial);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [flashed, setFlashed] = useState<Set<number>>(new Set());
  const [creating, setCreating] = useState(false);
  const [createDraft, setCreateDraft] = useState<CreateDraft>(EMPTY_CREATE);
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft>({ name: "" });
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [passwordDraft, setPasswordDraft] = useState<PasswordDraft>({ password: "", confirm: "" });
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formId = useId();

  const adminCount = rows.filter((r) => r.role === "admin").length;

  function flash(id: number) {
    setFlashed((s) => new Set(s).add(id));
    setTimeout(() => {
      setFlashed((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }, 1600);
  }

  async function changeRole(row: UserRow, role: Role) {
    if (role === row.role || busyId !== null) return;
    if (row.role === "admin" && role !== "admin" && adminCount <= 1) {
      toast.error("There must be at least one administrator.");
      return;
    }
    const before = rows;
    setBusyId(row.id);
    setRows((r) => r.map((u) => (u.id === row.id ? { ...u, role } : u)));
    try {
      const saved = await apiFetch<UserRow>(`/api/users/${row.id}`, { method: "PATCH", json: { role } });
      setRows((r) => r.map((u) => (u.id === row.id ? saved : u)));
      toast.success(row.id === currentUserId ? `Your role is now ${role}.` : `${saved.email} is now ${role}.`, {
        description: ROLE_HELP[role],
      });
    } catch (err) {
      setRows(before);
      flash(row.id);
      toast.error("That change was not saved", { description: err instanceof ApiClientError ? err.message : undefined });
    } finally {
      setBusyId(null);
    }
  }

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setCreateErrors({});
    try {
      const saved = await apiFetch<UserRow>("/api/users", {
        method: "POST",
        json: {
          username: createDraft.username.trim(),
          email: createDraft.email.trim(),
          name: createDraft.name.trim() || undefined,
          password: createDraft.password,
          role: createDraft.role,
        },
      });
      setRows((r) => [...r, saved].sort((a, b) => (a.username ?? a.email).localeCompare(b.username ?? b.email)));
      setCreating(false);
      setCreateDraft(EMPTY_CREATE);
      toast.success(`Created ${saved.username}`, { description: "They can sign in with username and password on the login page." });
    } catch (err) {
      if (err instanceof ApiClientError && err.fields) setCreateErrors(err.fields);
      toast.error(err instanceof ApiClientError ? err.message : "Could not create the user.");
    } finally {
      setSaving(false);
    }
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const saved = await apiFetch<UserRow>(`/api/users/${editing.id}`, {
        method: "PATCH",
        json: { name: editDraft.name.trim() || null },
      });
      setRows((r) => r.map((u) => (u.id === saved.id ? saved : u)));
      setEditing(null);
      toast.success("Name updated.");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Could not update the name.");
    } finally {
      setSaving(false);
    }
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetting) return;
    if (passwordDraft.password !== passwordDraft.confirm) {
      setPasswordError("The two passwords do not match.");
      return;
    }
    setPasswordError(null);
    setSaving(true);
    try {
      await apiFetch<UserRow>(`/api/users/${resetting.id}`, {
        method: "PATCH",
        json: { password: passwordDraft.password },
      });
      setResetting(null);
      setPasswordDraft({ password: "", confirm: "" });
      toast.success(`Password reset for ${resetting.username ?? resetting.email}.`);
    } catch (err) {
      if (err instanceof ApiClientError && err.fields?.password) setPasswordError(err.fields.password);
      toast.error(err instanceof ApiClientError ? err.message : "Could not reset the password.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Users"
        description="Local accounts and people who signed in with single sign-on. Roles control what they can change."
        actions={
          <Button variant="primary" onClick={() => { setCreating(true); setCreateDraft(EMPTY_CREATE); setCreateErrors({}); }}>
            <UserPlus aria-hidden /> Add local user
          </Button>
        }
      />

      <TableWrap>
        {rows.length === 0 ? (
          <EmptyState title="No users yet" action={<Button variant="primary" onClick={() => setCreating(true)}><Plus aria-hidden /> Add local user</Button>}>
            Create a local username and password to test without single sign-on, or wait for someone to sign in with SSO.
          </EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Person</Th>
                <Th>Sign-in</Th>
                <Th>Role</Th>
                <Th>Last signed in</Th>
                <Th>First seen</Th>
                <Th><span className="sr-only">Actions</span></Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const isYou = u.id === currentUserId;
                const lastAdmin = u.role === "admin" && adminCount <= 1;
                const local = u.auth_source === "local";
                return (
                  <Tr key={u.id} className={cn("hover:bg-canvas", flashed.has(u.id) && "bg-danger-bg")}>
                    <Td>
                      <div className="min-w-56">
                        <div className="font-medium text-ink">
                          {u.name || u.username || u.email}
                          {isYou ? <span className="ml-2 text-[12px] font-normal text-muted">(you)</span> : null}
                        </div>
                        <div className="truncate text-[12px] text-muted">
                          {local && u.username ? <span className="mr-2 font-mono">{u.username}</span> : null}
                          {u.email}
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <Badge tone={local ? "info" : "neutral"}>{local ? "Local" : "SSO"}</Badge>
                    </Td>
                    <Td>
                      <div className="flex flex-wrap items-center gap-2">
                        <NativeSelect
                          aria-label={`Role for ${u.email}`}
                          className="w-32"
                          value={u.role}
                          disabled={busyId === u.id || lastAdmin}
                          title={lastAdmin ? "Promote another admin before changing this account." : ROLE_HELP[u.role]}
                          onChange={(e) => void changeRole(u, e.target.value as Role)}
                        >
                          <option value="viewer">Viewer</option>
                          <option value="editor">Editor</option>
                          <option value="admin">Admin</option>
                        </NativeSelect>
                        <Badge tone={ROLE_TONE[u.role]} className="capitalize">
                          {u.role}
                        </Badge>
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">
                      <RelativeTime value={u.last_login} fallback="Never" />
                    </Td>
                    <Td className="whitespace-nowrap">{formatDate(u.created_at)}</Td>
                    <Td className="whitespace-nowrap text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Edit name for ${u.email}`}
                          onClick={() => {
                            setEditing(u);
                            setEditDraft({ name: u.name ?? "" });
                          }}
                        >
                          <Pencil aria-hidden />
                        </Button>
                        {local ? (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Reset password for ${u.username}`}
                            onClick={() => {
                              setResetting(u);
                              setPasswordDraft({ password: "", confirm: "" });
                              setPasswordError(null);
                            }}
                          >
                            <KeyRound aria-hidden />
                          </Button>
                        ) : null}
                      </div>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </TableWrap>

      <p className="mt-3 max-w-2xl text-[12px] text-muted">
        Local users sign in with username and password on the login page. SSO users appear when they sign in with the
        organisation account; their password is managed by the identity provider.
      </p>

      <Dialog
        open={creating}
        onOpenChange={setCreating}
        title="Add local user"
        description="They can sign in without single sign-on. Use this for test accounts."
        footer={
          <>
            <Button onClick={() => setCreating(false)}>Cancel</Button>
            <Button variant="primary" type="submit" form={`${formId}-create`} disabled={saving}>
              {saving ? "Creating…" : "Create user"}
            </Button>
          </>
        }
      >
        <form id={`${formId}-create`} className="space-y-3" onSubmit={(e) => void submitCreate(e)}>
          <div>
            <Label htmlFor={`${formId}-username`} className="mb-1">Username</Label>
            <Input id={`${formId}-username`} autoFocus value={createDraft.username} onChange={(e) => setCreateDraft({ ...createDraft, username: e.target.value })} aria-invalid={!!createErrors.username} />
            <FieldError>{createErrors.username}</FieldError>
            <FieldHint>Letters, numbers, dots, underscores or hyphens.</FieldHint>
          </div>
          <div>
            <Label htmlFor={`${formId}-email`} className="mb-1">Email</Label>
            <Input id={`${formId}-email`} type="email" value={createDraft.email} onChange={(e) => setCreateDraft({ ...createDraft, email: e.target.value })} aria-invalid={!!createErrors.email} />
            <FieldError>{createErrors.email}</FieldError>
          </div>
          <div>
            <Label htmlFor={`${formId}-name`} className="mb-1">Display name</Label>
            <Input id={`${formId}-name`} value={createDraft.name} onChange={(e) => setCreateDraft({ ...createDraft, name: e.target.value })} placeholder="Optional" />
          </div>
          <div>
            <Label htmlFor={`${formId}-password`} className="mb-1">Password</Label>
            <Input id={`${formId}-password`} type="password" autoComplete="new-password" value={createDraft.password} onChange={(e) => setCreateDraft({ ...createDraft, password: e.target.value })} aria-invalid={!!createErrors.password} />
            <FieldError>{createErrors.password}</FieldError>
            <FieldHint>At least 8 characters.</FieldHint>
          </div>
          <div>
            <Label htmlFor={`${formId}-role`} className="mb-1">Role</Label>
            <NativeSelect id={`${formId}-role`} value={createDraft.role} onChange={(e) => setCreateDraft({ ...createDraft, role: e.target.value as Role })}>
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
              <option value="admin">Admin</option>
            </NativeSelect>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title="Edit display name"
        description={editing ? editing.email : undefined}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" type="submit" form={`${formId}-edit`} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <form id={`${formId}-edit`} onSubmit={(e) => void submitEdit(e)}>
          <Label htmlFor={`${formId}-edit-name`} className="mb-1">Display name</Label>
          <Input id={`${formId}-edit-name`} autoFocus value={editDraft.name} onChange={(e) => setEditDraft({ name: e.target.value })} />
        </form>
      </Dialog>

      <Dialog
        open={resetting !== null}
        onOpenChange={(open) => !open && setResetting(null)}
        title="Reset password"
        description={resetting ? `Set a new password for ${resetting.username}.` : undefined}
        footer={
          <>
            <Button onClick={() => setResetting(null)}>Cancel</Button>
            <Button variant="primary" type="submit" form={`${formId}-password`} disabled={saving}>
              {saving ? "Saving…" : "Reset password"}
            </Button>
          </>
        }
      >
        <form id={`${formId}-password`} className="space-y-3" onSubmit={(e) => void submitPassword(e)}>
          <div>
            <Label htmlFor={`${formId}-new-pass`} className="mb-1">New password</Label>
            <Input id={`${formId}-new-pass`} type="password" autoComplete="new-password" autoFocus value={passwordDraft.password} onChange={(e) => setPasswordDraft({ ...passwordDraft, password: e.target.value })} />
          </div>
          <div>
            <Label htmlFor={`${formId}-confirm-pass`} className="mb-1">Confirm password</Label>
            <Input id={`${formId}-confirm-pass`} type="password" autoComplete="new-password" value={passwordDraft.confirm} onChange={(e) => setPasswordDraft({ ...passwordDraft, confirm: e.target.value })} />
            <FieldError>{passwordError}</FieldError>
          </div>
        </form>
      </Dialog>
    </>
  );
}
