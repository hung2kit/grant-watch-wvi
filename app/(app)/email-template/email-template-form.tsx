"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { RelativeTime } from "@/components/relative-time";
import { ConflictBanner, SaveBar, TextField } from "@/components/settings/fields";
import { PageHeader } from "@/components/shell/topbar";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/input";
import { ApiClientError, apiFetch } from "@/lib/client-api";
import { HTML_PLACEHOLDERS } from "@/lib/email/defaultHtml";
import {
  DEFAULT_EMAIL_TEMPLATE,
  emailTemplateSchema,
  type EmailTemplate,
  type EmailTemplateRecord,
} from "@/lib/email/template";
import { renderReport, sampleReportData } from "@/lib/email/report";
import { cn } from "@/lib/utils";

type RecordWithPreview = EmailTemplateRecord & { preview: { subject: string; html: string } };

function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const message = "You have unsaved changes. Leave this page and discard them?";
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (new URL(a.href, location.href).pathname === location.pathname) return;
      if (!window.confirm(message)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
}

const FIELD_GROUPS: {
  title: string;
  description: string;
  fields: { key: keyof EmailTemplate; label: string; hint?: string; multiline?: boolean; rows?: number }[];
}[] = [
  {
    title: "Subject and colours",
    description: "Subject uses {prefix}, {count} and {date}. Colours are hex, for example #ff6b00.",
    fields: [
      { key: "subject_template", label: "Subject template", hint: "Must include {count} and {date}." },
      { key: "brand_color", label: "Brand colour" },
      { key: "ink_color", label: "Text colour" },
    ],
  },
  {
    title: "Labels used inside the HTML",
    description: "These fill the {{…}} placeholders that are not generated blocks (top cards, source rows).",
    fields: [
      { key: "org_eyebrow", label: "Organisation line" },
      { key: "report_title", label: "Report title" },
      { key: "report_subtitle", label: "Subtitle", multiline: true, rows: 2 },
      { key: "monitoring_label", label: "Monitoring label" },
      { key: "overview_heading", label: "Overview heading" },
      { key: "stat_sites_label", label: "Websites scanned label" },
      { key: "stat_opps_label", label: "Opportunities identified label" },
      { key: "summary_heading", label: "Executive summary heading" },
      { key: "top_heading", label: "Top opportunities heading" },
      { key: "why_label", label: "Relevance callout label" },
      { key: "button_label", label: "Button label" },
      { key: "by_source_heading", label: "By-source heading" },
      { key: "col_source", label: "Source column" },
      { key: "col_opportunities", label: "Opportunities column" },
      { key: "col_total", label: "Total column" },
      { key: "col_relevance", label: "Relevance column" },
      { key: "empty_source", label: "Empty source message" },
      { key: "notes_heading", label: "Notes heading" },
      { key: "empty_notes", label: "Empty notes message" },
      { key: "footer_org", label: "Footer organisation name" },
      { key: "footer_disclaimer", label: "Footer disclaimer", multiline: true, rows: 3 },
    ],
  },
];

export function EmailTemplateForm({
  initial,
  subjectPrefix,
}: {
  initial: RecordWithPreview;
  subjectPrefix: string;
}) {
  const [saved, setSaved] = useState(initial);
  const [doc, setDoc] = useState<EmailTemplate>(initial.doc);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [tab, setTab] = useState<"html" | "labels">("html");

  const dirty = useMemo(() => JSON.stringify(doc) !== JSON.stringify(saved.doc), [doc, saved.doc]);
  useUnsavedGuard(dirty);

  const errors = useMemo(() => {
    const res = emailTemplateSchema.safeParse(doc);
    const out: Record<string, string> = {};
    if (!res.success) for (const i of res.error.issues) out[i.path.join(".")] ??= i.message;
    return out;
  }, [doc]);

  const preview = useMemo(() => {
    try {
      return renderReport(sampleReportData({ subjectPrefix }), emailTemplateSchema.parse(doc));
    } catch {
      return saved.preview;
    }
  }, [doc, subjectPrefix, saved.preview]);

  const set = useCallback((key: keyof EmailTemplate, value: string) => {
    setDoc((d) => ({ ...d, [key]: value }));
  }, []);

  async function save() {
    if (Object.keys(errors).length) {
      setShowErrors(true);
      toast.error("Some fields need attention before saving.");
      if (errors.html_body) setTab("html");
      return;
    }
    setSaving(true);
    try {
      const rec = await apiFetch<RecordWithPreview>("/api/email-template", {
        method: "PUT",
        json: { doc, version: saved.version },
      });
      setSaved(rec);
      setDoc(rec.doc);
      setConflict(null);
      setShowErrors(false);
      toast.success("Email template saved. The next report will use it.");
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setConflict(err.message);
        toast.error("Someone else saved first. Reload and try again.");
      } else {
        toast.error(err instanceof Error ? err.message : "Could not save.");
      }
    } finally {
      setSaving(false);
    }
  }

  function resetDefaults() {
    if (!window.confirm("Replace the form with the World Vision defaults? Unsaved edits will be lost.")) return;
    setDoc(structuredClone(DEFAULT_EMAIL_TEMPLATE));
    setShowErrors(false);
  }

  return (
    <>
      <PageHeader
        title="Email template"
        description="Edit the HTML of the funding report email. Changes apply from the next run."
        actions={
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
            <span>
              Last changed <RelativeTime value={saved.updated_at} />
              {saved.updated_by ? ` by ${saved.updated_by}` : ""}
            </span>
            <Button size="sm" onClick={resetDefaults}>
              Restore defaults
            </Button>
          </div>
        }
      />
      <ConflictBanner message={conflict} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="space-y-4">
          <div role="tablist" aria-label="Template editor" className="flex flex-wrap gap-1">
            {(
              [
                ["html", "HTML"],
                ["labels", "Labels & colours"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cn(
                  "h-8 rounded-md border px-3 text-[13px]",
                  tab === id ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink hover:bg-canvas",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "html" ? (
            <Card>
              <CardHeader
                title="HTML"
                description={
                  <span>
                    Keep <code className="text-[12px]">{"{{top_block}}"}</code> and{" "}
                    <code className="text-[12px]">{"{{source_rows}}"}</code> so opportunities still appear. Other
                    placeholders are listed below the editor.
                  </span>
                }
              />
              <CardBody className="space-y-3">
                <div>
                  <Label htmlFor="email-html" className="mb-1">
                    Email HTML
                  </Label>
                  <textarea
                    id="email-html"
                    spellCheck={false}
                    value={doc.html_body}
                    onChange={(e) => set("html_body", e.target.value)}
                    aria-invalid={showErrors && !!errors.html_body}
                    className="h-[min(55vh,640px)] w-full resize-y rounded-md border border-line bg-surface p-3 font-mono text-[12px] leading-relaxed text-ink aria-[invalid=true]:border-danger"
                  />
                  {showErrors && errors.html_body ? (
                    <p role="alert" className="mt-1 text-[12px] text-danger">
                      {errors.html_body}
                    </p>
                  ) : (
                    <p className="mt-1 text-[12px] text-muted">{doc.html_body.length.toLocaleString()} characters</p>
                  )}
                </div>
                <details className="rounded-md border border-line bg-canvas px-3 py-2 text-[12px]">
                  <summary className="cursor-pointer font-medium text-ink">Available placeholders</summary>
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {HTML_PLACEHOLDERS.map((p) => (
                      <li key={p}>
                        <code>{p}</code>
                      </li>
                    ))}
                  </ul>
                </details>
              </CardBody>
            </Card>
          ) : (
            FIELD_GROUPS.map((g) => (
              <Card key={g.title}>
                <CardHeader title={g.title} description={g.description} />
                <CardBody className="flex flex-col gap-4">
                  {g.fields.map((f) => (
                    <TextField
                      key={f.key}
                      label={f.label}
                      multiline={f.multiline}
                      rows={f.rows}
                      value={doc[f.key]}
                      hint={f.hint}
                      error={showErrors ? errors[f.key] : undefined}
                      onChange={(v) => set(f.key, v)}
                    />
                  ))}
                </CardBody>
              </Card>
            ))
          )}

          <SaveBar
            dirty={dirty}
            saving={saving}
            canEdit
            meta={<span>Version {saved.version}</span>}
            onSave={() => void save()}
            onDiscard={() => {
              setDoc(saved.doc);
              setShowErrors(false);
              setConflict(null);
            }}
          />
        </div>

        <Card className="xl:sticky xl:top-16 xl:self-start">
          <CardHeader
            title="Live preview"
            description={
              <span>
                Subject: <span className="font-medium text-ink">{preview.subject}</span>
              </span>
            }
          />
          <CardBody className="p-0">
            <iframe
              title="Email preview"
              sandbox=""
              srcDoc={preview.html}
              className="h-[min(75vh,920px)] w-full rounded-b-md border-0 bg-canvas"
            />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
