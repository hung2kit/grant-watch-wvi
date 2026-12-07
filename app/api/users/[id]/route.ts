import { requireRole } from "@/lib/auth";
import { idParam, ok, parseBody, route } from "@/lib/api";
import { updateUser, userPatch } from "@/lib/db/users";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const actor = await requireRole("admin");
  const id = idParam.parse((await params).id);
  const patch = await parseBody(req, userPatch);
  const row = await updateUser(id, patch, actor);
  return ok(row);
});
