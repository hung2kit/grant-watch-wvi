"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ApiClientError, apiFetch } from "@/lib/client-api";
import { settingsSchema, type Settings, type SettingsRecord } from "@/lib/settings";

function setPath<T>(obj: T, path: string, value: unknown): T {
  const keys = path.split(".");
  const clone = structuredClone(obj) as Record<string, unknown>;
  let cur = clone;
  keys.slice(0, -1).forEach((k) => {
    cur = cur[k] as Record<string, unknown>;
  });
  cur[keys[keys.length - 1]!] = value;
  return clone as T;
}

/** Warns before leaving the page (reload, close, or in-app link) while there are unsaved edits. */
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

export function useSettingsForm(initial: SettingsRecord) {
  const [saved, setSaved] = useState(initial);
  const [doc, setDoc] = useState<Settings>(initial.doc);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const dirty = useMemo(() => JSON.stringify(doc) !== JSON.stringify(saved.doc), [doc, saved.doc]);
  useUnsavedGuard(dirty);

  const errors = useMemo(() => {
    const res = settingsSchema.safeParse(doc);
    const out: Record<string, string> = {};
    if (!res.success) for (const i of res.error.issues) out[i.path.join(".")] ??= i.message;
    return out;
  }, [doc]);

  const set = useCallback((path: string, value: unknown) => setDoc((d) => setPath(d, path, value)), []);

  const save = useCallback(
    async (successMsg = "Settings saved.") => {
      if (Object.keys(errors).length) {
        setShowErrors(true);
        toast.error("Some fields need attention before saving.");
        return false;
      }
      setSaving(true);
      try {
        const rec = await apiFetch<SettingsRecord>("/api/settings", {
          method: "PUT",
          json: { doc, version: saved.version },
        });
        setSaved(rec);
        setDoc(rec.doc);
        setConflict(null);
        setShowErrors(false);
        toast.success(successMsg);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Could not save settings.";
        if (err instanceof ApiClientError && err.status === 409) setConflict(msg);
        toast.error(err instanceof ApiClientError && err.status === 409 ? "Not saved: settings changed elsewhere." : msg);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [doc, errors, saved.version],
  );

  const discard = useCallback(() => {
    setDoc(saved.doc);
    setShowErrors(false);
  }, [saved.doc]);

  return {
    doc,
    set,
    save,
    discard,
    dirty,
    saving,
    conflict,
    errors: showErrors ? errors : ({} as Record<string, string>),
    allErrors: errors,
    version: saved.version,
    updatedAt: saved.updated_at,
    updatedBy: saved.updated_by,
  };
}
