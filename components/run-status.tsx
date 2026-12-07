import { Badge, type BadgeTone } from "@/components/ui/badge";
import type { RunRow } from "@/lib/runs";

const STATUS: Record<RunRow["status"], { label: string; tone: BadgeTone }> = {
  running: { label: "Running", tone: "info" },
  success: { label: "Finished", tone: "ok" },
  failed: { label: "Failed", tone: "danger" },
  skipped: { label: "Skipped", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function RunStatusBadge({ status }: { status: RunRow["status"] }) {
  const s = STATUS[status] ?? { label: status, tone: "neutral" as const };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

/** "Scheduled" or "Run now by alice@example.org". */
export function triggerLabel(trigger: string): string {
  if (trigger === "schedule") return "Scheduled";
  if (trigger.startsWith("manual:")) return `Run now by ${trigger.slice("manual:".length)}`;
  return trigger;
}
