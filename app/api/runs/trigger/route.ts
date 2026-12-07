import { formatDistanceStrict } from "date-fns";
import { HttpError, requireRole } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { getBoss } from "@/lib/queue";
import { createRun, RunInProgressError } from "@/lib/runs";

export const POST = route(async () => {
  const user = await requireRole("editor");
  const boss = await getBoss("web");
  try {
    const run = await createRun(boss, { trigger: `manual:${user.email}` });
    return ok({ id: run!.id, started_at: run!.started_at }, { status: 201 });
  } catch (err) {
    if (err instanceof RunInProgressError) {
      const startedMs = new Date(err.run.started_at).getTime();
      const ago = Date.now() - startedMs < 60_000 ? "just now" : `${formatDistanceStrict(startedMs, Date.now())} ago`;
      throw new HttpError(409, `A run is already in progress (run ${err.run.id}, started ${ago}). Wait for it to finish.`, {
        runId: String(err.run.id),
      });
    }
    throw err;
  }
});
