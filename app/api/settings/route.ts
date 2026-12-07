import { HttpError, requireRole } from "@/lib/auth";
import { ok, parseBody, route } from "@/lib/api";
import { getScheduleContext, getSettings, saveSettings, SettingsConflictError } from "@/lib/db/settings";
import { formatRelative } from "@/lib/format";
import { settingsPut } from "@/lib/settings";

export const GET = route(async () => {
  await requireRole("viewer");
  const [settings, ctx] = await Promise.all([getSettings(), getScheduleContext()]);
  return ok({ ...settings, schedule_context: { last_slot: ctx.lastSlot?.toISOString() ?? null, since: ctx.since.toISOString() } });
});

export const PUT = route(async (req) => {
  const user = await requireRole("editor");
  const { doc, version } = await parseBody(req, settingsPut);
  try {
    return ok(await saveSettings(doc, version, user.email));
  } catch (err) {
    if (err instanceof SettingsConflictError) {
      const who = err.current.updated_by ?? "someone else";
      throw new HttpError(
        409,
        `${who} saved changes ${formatRelative(err.current.updated_at, "recently")}, after you opened this page. Reload to see their version, then apply your changes again.`,
      );
    }
    throw err;
  }
});
