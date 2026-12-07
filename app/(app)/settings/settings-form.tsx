"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shell/topbar";
import { RelativeTime } from "@/components/relative-time";
import { ConflictBanner, NumberField, SaveBar, SwitchField, TextField } from "@/components/settings/fields";
import { useSettingsForm } from "@/components/settings/use-settings-form";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ApiClientError, apiFetch } from "@/lib/client-api";
import type { SettingsRecord } from "@/lib/settings";

export function SettingsForm({
  initial,
  canEdit,
  isAdmin,
}: {
  initial: SettingsRecord;
  canEdit: boolean;
  isAdmin: boolean;
}) {
  const f = useSettingsForm(initial);
  const d = f.doc;
  const e = f.errors;
  const ro = !canEdit;
  const num = (path: string) => (v: number) => f.set(path, v);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  async function clearScanCache() {
    if (clearing) return;
    setClearing(true);
    try {
      const res = await apiFetch<{ cleared: number }>("/api/settings/clear-scan-cache", { method: "POST" });
      toast.success(
        res.cleared
          ? `Cleared scan cache on ${res.cleared} page${res.cleared === 1 ? "" : "s"}.`
          : "Scan cache was already empty.",
        { description: "The next run will search and read pages again instead of skipping them." },
      );
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Could not clear the scan cache.");
    } finally {
      setClearing(false);
      setConfirmClear(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Settings"
        description="How Grant Watch searches, reads and scores pages. Changes apply from the next run."
      />
      <ConflictBanner message={f.conflict} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Organisation profile"
            description="Who we are and what we fund. The AI scores every opportunity against this text, so be specific about sectors, regions and grant sizes."
          />
          <CardBody>
            <TextField
              label="Profile"
              multiline
              rows={8}
              placeholder="e.g. We are an international NGO working on child protection, education and WASH in Viet Nam, Laos and Cambodia. We apply for grants from USD 50,000 to 2 million…"
              value={d.org_profile}
              disabled={ro}
              error={e["org_profile"]}
              hint={`${d.org_profile.length.toLocaleString()} / 10,000 characters`}
              onChange={(v) => f.set("org_profile", v)}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Search" description="How candidate pages are found on each website." />
          <CardBody className="flex flex-col gap-4">
            <TextField
              label="Search query"
              value={d.search.query}
              disabled={ro}
              error={e["search.query"]}
              hint="Combined with “site:” for each website. Use OR between words."
              onChange={(v) => f.set("search.query", v)}
            />
            <NumberField
              label="Results per website"
              min={1}
              max={100}
              value={d.search.results_per_site}
              disabled={ro}
              error={e["search.results_per_site"]}
              onChange={num("search.results_per_site")}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Limits" description="Caps that bound the cost and length of a run." />
          <CardBody className="flex flex-col gap-4">
            <NumberField
              label="Pages read per run"
              min={1}
              max={500}
              value={d.limits.max_pages_per_run}
              disabled={ro}
              error={e["limits.max_pages_per_run"]}
              hint="Each page read is one AI call. New pages are read first."
              onChange={num("limits.max_pages_per_run")}
            />
            <NumberField
              label="Run timeout"
              suffix="minutes"
              min={10}
              max={720}
              value={d.limits.run_timeout_minutes}
              disabled={ro}
              error={e["limits.run_timeout_minutes"]}
              hint="A run still going after this long is marked failed."
              onChange={num("limits.run_timeout_minutes")}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="AI models" description="OpenAI model names used by the worker." />
          <CardBody className="flex flex-col gap-4">
            <TextField
              label="Model for reading pages"
              value={d.ai.model_extract}
              disabled={ro}
              error={e["ai.model_extract"]}
              hint="Also used to decide which pages are worth reading."
              onChange={(v) => f.set("ai.model_extract", v)}
            />
            <TextField
              label="Model for the report summary"
              value={d.ai.model_rank}
              disabled={ro}
              error={e["ai.model_rank"]}
              onChange={(v) => f.set("ai.model_rank", v)}
            />
            <NumberField
              label="Characters read per page"
              min={1000}
              max={100000}
              value={d.ai.max_chars_per_page}
              disabled={ro}
              error={e["ai.max_chars_per_page"]}
              onChange={num("ai.max_chars_per_page")}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Scoring" description="How strict the report is." />
          <CardBody className="flex flex-col gap-4">
            <NumberField
              label="Minimum fit to feature"
              suffix="out of 100"
              min={0}
              max={100}
              value={d.scoring.min_fit_to_feature}
              disabled={ro}
              error={e["scoring.min_fit_to_feature"]}
              hint="Only opportunities at or above this score are featured at the top of the email."
              onChange={num("scoring.min_fit_to_feature")}
            />
            <SwitchField
              label="Require evidence"
              hint="Discard items with no deadline, launch date or grant value — they were not read from a real page."
              checked={d.scoring.require_evidence}
              disabled={ro}
              onChange={(v) => f.set("scoring.require_evidence", v)}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Recheck intervals"
            description="How long to wait before reading a page again, depending on what was found last time."
          />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <NumberField
              label="Closing-soon window"
              suffix="days"
              value={d.recheck.deadline_soon_days}
              disabled={ro}
              error={e["recheck.deadline_soon_days"]}
              hint="A deadline within this many days counts as closing soon."
              onChange={num("recheck.deadline_soon_days")}
            />
            <NumberField
              label="Closing soon"
              suffix="days"
              value={d.recheck.soon_days}
              disabled={ro}
              error={e["recheck.soon_days"]}
              onChange={num("recheck.soon_days")}
            />
            <NumberField
              label="Open, later deadline"
              suffix="days"
              value={d.recheck.open_days}
              disabled={ro}
              error={e["recheck.open_days"]}
              onChange={num("recheck.open_days")}
            />
            <NumberField
              label="Rolling, no deadline"
              suffix="days"
              value={d.recheck.rolling_days}
              disabled={ro}
              error={e["recheck.rolling_days"]}
              onChange={num("recheck.rolling_days")}
            />
            <NumberField
              label="Expired"
              suffix="days"
              value={d.recheck.expired_days}
              disabled={ro}
              error={e["recheck.expired_days"]}
              onChange={num("recheck.expired_days")}
            />
            <NumberField
              label="Nothing found"
              suffix="days"
              value={d.recheck.barren_days}
              disabled={ro}
              error={e["recheck.barren_days"]}
              onChange={num("recheck.barren_days")}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Email" description="The report sent to recipients." />
          <CardBody className="flex flex-col gap-4">
            <TextField
              label="Subject prefix"
              value={d.email.subject_prefix}
              disabled={ro}
              error={e["email.subject_prefix"]}
              onChange={(v) => f.set("email.subject_prefix", v)}
            />
            <SwitchField
              label="Always send a report"
              hint="On: still email when a run finds nothing open (or only closed/expired items). Off: skip the email in that case."
              checked={d.email.send_when_empty}
              disabled={ro}
              onChange={(v) => f.set("email.send_when_empty", v)}
            />
            <SwitchField
              label="Include low-fit opportunities"
              hint="On: low scores go in the email with the rest. Off: only medium and high fits are emailed; when a run skips email, page cache for that run is cleared so the next run scans those pages again."
              checked={d.email.include_low_fit}
              disabled={ro}
              onChange={(v) => f.set("email.include_low_fit", v)}
            />
          </CardBody>
        </Card>

        {isAdmin ? (
          <Card className="xl:col-span-2">
            <CardHeader
              title="Scan cache"
              description="Pages already read are skipped until their recheck interval is due. Clear the cache to force a full re-scan on the next run."
            />
            <CardBody className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xl text-[13px] text-muted">
                This resets page status and recheck times only. Websites, recipients and opportunities already found are
                kept.
              </p>
              <Button variant="danger" disabled={clearing} onClick={() => setConfirmClear(true)}>
                {clearing ? "Clearing…" : "Clear scan cache"}
              </Button>
            </CardBody>
          </Card>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear scan cache?"
        description="The next run will search and read pages again instead of skipping ones already processed. Opportunities already found are not deleted."
        confirmLabel="Clear scan cache"
        destructive
        onConfirm={() => void clearScanCache()}
      />

      <SaveBar
        dirty={f.dirty}
        saving={f.saving}
        canEdit={canEdit}
        onSave={() => void f.save()}
        onDiscard={f.discard}
        meta={
          f.updatedBy ? (
            <>
              Last changed by {f.updatedBy} <RelativeTime value={f.updatedAt} />.
            </>
          ) : (
            "Default settings."
          )
        }
      />
    </>
  );
}
