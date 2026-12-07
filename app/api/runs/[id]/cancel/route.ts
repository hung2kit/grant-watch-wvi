import { HttpError, requireRole } from "@/lib/auth";
import { idParam, ok, route } from "@/lib/api";
import { cancelRun } from "@/lib/runs";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (_req, { params }) => {
  const user = await requireRole("editor");
  const id = idParam.parse((await params).id);
  const run = await cancelRun(id, user.email);
  if (!run) throw new HttpError(409, "That run is not running any more.");
  return ok({ id: run.id, status: run.status, error: run.error });
});
