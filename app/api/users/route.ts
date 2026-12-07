import { requireRole } from "@/lib/auth";
import { ok, parseBody, route } from "@/lib/api";
import { createLocalUser, listUsers, userCreate } from "@/lib/db/users";

export const GET = route(async () => {
  await requireRole("admin");
  return ok(await listUsers());
});

export const POST = route(async (req) => {
  const actor = await requireRole("admin");
  const input = await parseBody(req, userCreate);
  const row = await createLocalUser(input, actor.email);
  return ok(row, { status: 201 });
});
