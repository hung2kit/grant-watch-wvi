"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiFetch, ApiClientError } from "@/lib/client-api";

/** Dispatched on window after a run is queued, so open pages can start following it. */
export const RUN_STARTED_EVENT = "gw:run-started";

export function RunNowButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function trigger() {
    if (busy) return;
    setBusy(true);
    try {
      const run = await apiFetch<{ id: number }>("/api/runs/trigger", { method: "POST" });
      toast.success(`Run ${run.id} started`, { description: "The worker picks it up within a few seconds. Progress shows on the dashboard." });
      window.dispatchEvent(new CustomEvent(RUN_STARTED_EVENT, { detail: run }));
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError && err.status === 409 ? "A run is already in progress" : "Could not start a run", {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="primary" size="sm" onClick={trigger} disabled={busy} aria-busy={busy}>
      <Play aria-hidden />
      {busy ? "Starting…" : "Run now"}
    </Button>
  );
}
