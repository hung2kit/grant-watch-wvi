"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shell/topbar";
import { RelativeTime } from "@/components/relative-time";
import { ConflictBanner } from "@/components/settings/fields";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FieldError, FieldHint, Input, Label, NativeSelect } from "@/components/ui/input";
import { ApiClientError, apiFetch } from "@/lib/client-api";
import type { SmtpSettingsPublic } from "@/lib/smtp/config";
import { cn } from "@/lib/utils";

type Draft = {
  host: string;
  port: number;
  username: string;
  password: string;
  domain: string;
  auth: "login" | "none";
  security: "starttls" | "tls" | "ssl" | "noverify";
  from: string;
};

function toDraft(p: SmtpSettingsPublic): Draft {
  return {
    host: p.doc.host,
    port: p.doc.port,
    username: p.doc.username,
    password: "",
    domain: p.doc.domain,
    auth: p.doc.auth,
    security: p.doc.security,
    from: p.doc.from,
  };
}

const SECURITY: { value: Draft["security"]; label: string }[] = [
  { value: "starttls", label: "STARTTLS" },
  { value: "tls", label: "TLS" },
  { value: "ssl", label: "SSL" },
  { value: "noverify", label: "Noverify" },
];

export function SmtpForm({ initial }: { initial: SmtpSettingsPublic }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [version, setVersion] = useState(initial.version);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [passwordSet, setPasswordSet] = useState(initial.doc.password_set);

  const dirty =
    draft.host !== saved.doc.host ||
    draft.port !== saved.doc.port ||
    draft.username !== saved.doc.username ||
    draft.domain !== saved.doc.domain ||
    draft.auth !== saved.doc.auth ||
    draft.security !== saved.doc.security ||
    draft.from !== saved.doc.from ||
    draft.password.length > 0;

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => {
      const n = { ...e };
      delete n[key];
      return n;
    });
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setConflict(null);
    try {
      const result = await apiFetch<SmtpSettingsPublic>("/api/smtp", {
        method: "PUT",
        json: {
          version,
          doc: {
            host: draft.host,
            port: draft.port,
            username: draft.username,
            password: draft.password || undefined,
            domain: draft.domain,
            auth: draft.auth,
            security: draft.security,
            from: draft.from,
          },
        },
      });
      setSaved(result);
      setVersion(result.version);
      setPasswordSet(result.doc.password_set);
      setDraft(toDraft(result));
      setErrors({});
      toast.success("SMTP settings saved.");
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 409) setConflict(err.message);
        else if (err.fields) setErrors(err.fields);
        else toast.error(err.message);
      } else toast.error("Could not save SMTP settings.");
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    if (testing) return;
    setTesting(true);
    setErrors({});
    try {
      await apiFetch("/api/smtp/test", {
        method: "POST",
        json: {
          host: draft.host,
          port: draft.port,
          username: draft.username,
          password: draft.password || undefined,
          domain: draft.domain,
          auth: draft.auth,
          security: draft.security,
          from: draft.from,
        },
      });
      toast.success("Connection successful.");
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.fields) setErrors(err.fields);
        toast.error(err.message);
      } else toast.error("Connection test failed.");
    } finally {
      setTesting(false);
    }
  }

  function discard() {
    setDraft(toDraft(saved));
    setErrors({});
    setConflict(null);
  }

  return (
    <>
      <PageHeader
        title="Email SMTP"
        description="How Grant Watch connects to the mail server when sending funding reports."
      />
      <ConflictBanner message={conflict} />

      <Card className="max-w-3xl">
        <CardHeader title="Server" description="Credentials are stored for the worker. Leave password blank when saving to keep the current one." />
        <CardBody className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="smtp-host" className="mb-1">
                Host
              </Label>
              <Input
                id="smtp-host"
                value={draft.host}
                placeholder="smtp-mail.outlook.com"
                aria-invalid={!!errors.host}
                onChange={(e) => set("host", e.target.value)}
              />
              <FieldError>{errors.host}</FieldError>
            </div>
            <div>
              <Label htmlFor="smtp-port" className="mb-1">
                Port
              </Label>
              <Input
                id="smtp-port"
                type="number"
                inputMode="numeric"
                value={draft.port}
                aria-invalid={!!errors.port}
                onChange={(e) => set("port", Number(e.target.value) || 0)}
              />
              <FieldError>{errors.port}</FieldError>
            </div>
            <div>
              <Label htmlFor="smtp-user" className="mb-1">
                Username
              </Label>
              <Input
                id="smtp-user"
                autoComplete="username"
                value={draft.username}
                aria-invalid={!!errors.username}
                onChange={(e) => set("username", e.target.value)}
              />
              <FieldError>{errors.username}</FieldError>
            </div>
            <div>
              <Label htmlFor="smtp-pass" className="mb-1">
                Password
              </Label>
              <Input
                id="smtp-pass"
                type="password"
                autoComplete="new-password"
                value={draft.password}
                placeholder={passwordSet ? "••••••••" : ""}
                aria-invalid={!!errors.password}
                onChange={(e) => set("password", e.target.value)}
              />
              <FieldError>{errors.password}</FieldError>
              {passwordSet && !draft.password ? <FieldHint>Password is set. Enter a new one only to change it.</FieldHint> : null}
            </div>
            <div>
              <Label htmlFor="smtp-domain" className="mb-1">
                Domain (optional)
              </Label>
              <Input
                id="smtp-domain"
                value={draft.domain}
                aria-invalid={!!errors.domain}
                onChange={(e) => set("domain", e.target.value)}
              />
              <FieldError>{errors.domain}</FieldError>
            </div>
            <div>
              <Label htmlFor="smtp-auth" className="mb-1">
                Authentication
              </Label>
              <NativeSelect
                id="smtp-auth"
                value={draft.auth}
                onChange={(e) => set("auth", e.target.value as Draft["auth"])}
              >
                <option value="login">Login</option>
                <option value="none">None</option>
              </NativeSelect>
            </div>
          </div>

          <fieldset>
            <legend className="mb-2 text-[13px] font-medium text-ink">SMTP Security</legend>
            <div className="flex flex-wrap gap-4">
              {SECURITY.map((s) => (
                <label key={s.value} className="flex items-center gap-2 text-[13px]">
                  <input
                    type="radio"
                    name="smtp-security"
                    className="size-4 accent-ink"
                    checked={draft.security === s.value}
                    onChange={() => set("security", s.value)}
                  />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <Label htmlFor="smtp-from" className="mb-1">
              Send from Email
            </Label>
            <Input
              id="smtp-from"
              type="email"
              value={draft.from}
              aria-invalid={!!errors.from}
              onChange={(e) => set("from", e.target.value)}
            />
            <FieldError>{errors.from}</FieldError>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-[13px] text-muted">
              {dirty ? (
                <span className="font-medium text-ink">You have unsaved changes.</span>
              ) : (
                <>
                  Last saved <RelativeTime value={saved.updated_at} />
                  {saved.updated_by ? <> by {saved.updated_by}</> : null}
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={testing || saving} onClick={() => void testConnection()}>
                {testing ? "Testing…" : "Test connection"}
              </Button>
              <Button disabled={!dirty || saving} onClick={discard}>
                Discard
              </Button>
              <Button
                variant="primary"
                disabled={!dirty || saving}
                className={cn(!dirty && "opacity-60")}
                onClick={() => void save()}
              >
                {saving ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>
    </>
  );
}
