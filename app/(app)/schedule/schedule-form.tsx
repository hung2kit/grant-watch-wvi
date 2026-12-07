"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { formatDistanceToNowStrict } from "date-fns";
import { PageHeader } from "@/components/shell/topbar";
import { ConflictBanner, NumberField, SaveBar, SwitchField } from "@/components/settings/fields";
import { useSettingsForm } from "@/components/settings/use-settings-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FieldError, Input, Label, NativeSelect } from "@/components/ui/input";
import { CHECK_INTERVAL_MINUTES, upcomingRuns } from "@/lib/domain/schedule";
import { RelativeTime } from "@/components/relative-time";
import { scheduleSchema, type SettingsRecord } from "@/lib/settings";

export function ScheduleForm({
  initial,
  lastSlot,
  since,
  zones,
  canEdit,
}: {
  initial: SettingsRecord;
  lastSlot: string | null;
  since: string;
  zones: string[];
  canEdit: boolean;
}) {
  const f = useSettingsForm(initial);
  const s = f.doc.schedule;
  const timeId = useId();
  const tzId = useId();
  const [now, setNow] = useState<Date | null>(null);
  const [browserTz, setBrowserTz] = useState<string | null>(null);

  useEffect(() => {
    setNow(new Date());
    setBrowserTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const preview = useMemo(() => {
    if (!now) return null;
    const parsed = scheduleSchema.safeParse(s);
    if (!parsed.success) return "invalid" as const;
    // With no scheduled run yet, the series starts from when the schedule is saved — i.e. now, if edited.
    const ctx = { lastSlot: lastSlot ? new Date(lastSlot) : null, since: !lastSlot && f.dirty ? now : new Date(since) };
    return upcomingRuns(parsed.data, ctx, now, 3);
  }, [s, lastSlot, since, now, f.dirty]);

  return (
    <>
      <PageHeader
        title="Schedule"
        description="When Grant Watch scans the websites and emails the report. “Run now” on the dashboard never moves these times."
      />
      <ConflictBanner message={f.conflict} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Frequency and time" />
          <CardBody className="flex flex-col gap-4">
            <SwitchField
              label="Run on a schedule"
              hint={s.enabled ? "Runs start automatically at the times shown." : "Only “Run now” starts a run while this is off."}
              checked={s.enabled}
              disabled={!canEdit}
              onChange={(v) => f.set("schedule.enabled", v)}
            />
            <NumberField
              label="Frequency"
              suffix={s.every_n_days === 1 ? "day — every day" : "days between runs"}
              min={1}
              max={60}
              value={s.every_n_days}
              disabled={!canEdit}
              error={f.allErrors["schedule.every_n_days"]}
              onChange={(v) => f.set("schedule.every_n_days", v)}
            />
            <div>
              <Label htmlFor={timeId}>Time of day</Label>
              <Input
                id={timeId}
                type="time"
                className="mt-1 w-32 tabular-nums"
                value={s.at_time}
                disabled={!canEdit}
                aria-invalid={!!f.allErrors["schedule.at_time"]}
                onChange={(e) => f.set("schedule.at_time", e.target.value)}
              />
              <FieldError>{f.allErrors["schedule.at_time"]}</FieldError>
            </div>
            <div>
              <Label htmlFor={tzId}>Timezone</Label>
              <NativeSelect
                id={tzId}
                className="mt-1 max-w-sm"
                value={s.timezone}
                disabled={!canEdit}
                onChange={(e) => f.set("schedule.timezone", e.target.value)}
              >
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z.replaceAll("_", " ")}
                  </option>
                ))}
              </NativeSelect>
              <FieldError>{f.allErrors["schedule.timezone"]}</FieldError>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Next runs"
            description={f.dirty ? "Preview of your unsaved changes." : "Based on the saved schedule."}
          />
          <CardBody>
            {preview === null ? (
              <div className="h-24" aria-hidden />
            ) : preview === "invalid" ? (
              <p className="text-[13px] text-muted">Fix the highlighted fields to see the upcoming runs.</p>
            ) : preview.length === 0 ? (
              <p className="text-[13px] text-muted">
                The schedule is off, so no runs will start automatically. Switch on “Run on a schedule” to plan runs.
              </p>
            ) : (
              <ol className="flex flex-col divide-y divide-line">
                {preview.map((r, i) => (
                  <li key={r.at.toISOString()} className="flex items-baseline justify-between gap-3 py-2 first:pt-0">
                    <div>
                      <div className="font-medium tabular-nums">
                        {formatInTimeZone(r.at, s.timezone, "EEE dd MMM yyyy, HH:mm")}{" "}
                        <span className="font-normal text-muted">{formatInTimeZone(r.at, s.timezone, "zzz")}</span>
                      </div>
                      {browserTz &&
                      formatInTimeZone(r.at, browserTz, "EEE dd MMM, HH:mm") !==
                        formatInTimeZone(r.at, s.timezone, "EEE dd MMM, HH:mm") ? (
                        <div className="text-[12px] text-muted tabular-nums">
                          {formatInTimeZone(r.at, browserTz, "EEE dd MMM, HH:mm")} your time
                        </div>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-[13px] text-muted">
                      {r.overdue ? (
                        <span className="text-warn">Due now — starts within {CHECK_INTERVAL_MINUTES} minutes</span>
                      ) : i === 0 ? (
                        `in ${formatDistanceToNowStrict(r.at)}`
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-3 border-t border-line pt-3 text-[12px] text-muted">
              {lastSlot
                ? `Counted from the last scheduled run (${formatInTimeZone(new Date(lastSlot), s.timezone, "dd MMM yyyy, HH:mm zzz")}).`
                : "No scheduled run yet; the first one is the next time of day after the schedule is saved."}{" "}
              The worker checks every {CHECK_INTERVAL_MINUTES} minutes, so a run starts up to {CHECK_INTERVAL_MINUTES}{" "}
              minutes after its time.
            </p>
          </CardBody>
        </Card>
      </div>

      <SaveBar
        dirty={f.dirty}
        saving={f.saving}
        canEdit={canEdit}
        onSave={() => void f.save("Schedule saved.")}
        onDiscard={f.discard}
        meta={
          f.updatedBy ? (
            <>
              Last changed by {f.updatedBy} <RelativeTime value={f.updatedAt} />.
            </>
          ) : (
            "Default schedule."
          )
        }
      />
    </>
  );
}
