import { getCurrentUser, hasRole } from "@/lib/auth";
import { getScheduleContext, getSettings } from "@/lib/db/settings";
import { ScheduleForm } from "./schedule-form";

export const metadata = { title: "Schedule" };

export default async function SchedulePage() {
  const [user, settings, ctx] = await Promise.all([getCurrentUser(), getSettings(), getScheduleContext()]);
  const zones = Array.from(new Set(["UTC", ...Intl.supportedValuesOf("timeZone"), settings.doc.schedule.timezone])).sort();
  return (
    <ScheduleForm
      initial={settings}
      lastSlot={ctx.lastSlot?.toISOString() ?? null}
      since={ctx.since.toISOString()}
      zones={zones}
      canEdit={hasRole(user, "editor")}
    />
  );
}
