"use client";

import { useId } from "react";
import { FieldError, FieldHint, Input, Label, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

interface Base {
  label: string;
  hint?: React.ReactNode;
  error?: string;
  disabled?: boolean;
  className?: string;
}

export function NumberField({
  value,
  onChange,
  min,
  max,
  suffix,
  ...p
}: Base & { value: number; onChange: (v: number) => void; min?: number; max?: number; suffix?: string }) {
  const id = useId();
  return (
    <div className={p.className}>
      <Label htmlFor={id}>{p.label}</Label>
      <div className="mt-1 flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          className="w-28 tabular-nums"
          min={min}
          max={max}
          disabled={p.disabled}
          value={Number.isFinite(value) ? value : ""}
          aria-invalid={!!p.error}
          aria-describedby={p.error ? `${id}-err` : undefined}
          onChange={(e) => onChange(e.target.value === "" ? Number.NaN : Number(e.target.value))}
        />
        {suffix ? <span className="text-[13px] text-muted">{suffix}</span> : null}
      </div>
      {p.error ? <FieldError id={`${id}-err`}>{p.error}</FieldError> : p.hint ? <FieldHint>{p.hint}</FieldHint> : null}
    </div>
  );
}

export function TextField({
  value,
  onChange,
  multiline,
  placeholder,
  rows,
  ...p
}: Base & { value: string; onChange: (v: string) => void; multiline?: boolean; placeholder?: string; rows?: number }) {
  const id = useId();
  const common = {
    id,
    value,
    placeholder,
    disabled: p.disabled,
    "aria-invalid": !!p.error,
    "aria-describedby": p.error ? `${id}-err` : undefined,
  };
  return (
    <div className={p.className}>
      <Label htmlFor={id}>{p.label}</Label>
      <div className="mt-1">
        {multiline ? (
          <Textarea {...common} rows={rows ?? 6} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <Input {...common} onChange={(e) => onChange(e.target.value)} />
        )}
      </div>
      {p.error ? <FieldError id={`${id}-err`}>{p.error}</FieldError> : p.hint ? <FieldHint>{p.hint}</FieldHint> : null}
    </div>
  );
}

export function SwitchField({
  checked,
  onChange,
  ...p
}: Base & { checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className={cn("flex items-start gap-3", p.className)}>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={p.disabled} className="mt-0.5" />
      <div>
        <Label htmlFor={id}>{p.label}</Label>
        {p.hint ? <FieldHint>{p.hint}</FieldHint> : null}
      </div>
    </div>
  );
}

export function SaveBar({
  dirty,
  saving,
  canEdit,
  onSave,
  onDiscard,
  meta,
}: {
  dirty: boolean;
  saving: boolean;
  canEdit: boolean;
  onSave: () => void;
  onDiscard: () => void;
  meta: React.ReactNode;
}) {
  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-4 py-3 lg:-mx-6 lg:px-6">
      <p className="text-[13px] text-muted" role="status">
        {dirty ? <span className="font-medium text-ink">You have unsaved changes.</span> : meta}
      </p>
      {canEdit ? (
        <div className="flex gap-2">
          <Button disabled={!dirty || saving} onClick={onDiscard}>
            Discard
          </Button>
          <Button variant="primary" disabled={!dirty || saving} onClick={onSave}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      ) : (
        <p className="text-[13px] text-muted">You have read-only access.</p>
      )}
    </div>
  );
}

export function ConflictBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-danger-bg px-3 py-2 text-[13px] text-danger">
      <span>{message}</span>
      <Button size="sm" onClick={() => window.location.reload()}>
        Reload settings
      </Button>
    </div>
  );
}
