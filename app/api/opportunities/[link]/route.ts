import { z } from "zod";
import { HttpError, requireRole } from "@/lib/auth";
import { ok, parseBody, route } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { queryOne, withTransaction } from "@/lib/db/client";
import { getOpportunity, type OpportunityRow } from "@/lib/db/opportunities";

type Ctx = { params: Promise<{ link: string }> };

const action = z
  .object({ action: z.enum(["review", "unreview", "dismiss", "undismiss", "resend"]) })
  .strict();

const UPDATES: Record<z.infer<typeof action>["action"], string> = {
  review: "reviewed_at = now()",
  unreview: "reviewed_at = NULL",
  dismiss: "dismissed_at = now()",
  undismiss: "dismissed_at = NULL",
  resend: "notified_at = NULL, updated_at = now()",
};

/** The key arrives percent-encoded in a single path segment; some proxies decode it once already. */
function linkParam(raw: string): string {
  let v = raw;
  for (let i = 0; i < 2 && /%[0-9a-f]{2}/i.test(v) && !/^https?:\/\//i.test(v); i++) {
    try {
      v = decodeURIComponent(v);
    } catch {
      break;
    }
  }
  if (!/^https?:\/\/\S+$/i.test(v) || v.length > 2048) throw new HttpError(400, "That is not a valid opportunity link.");
  return v;
}

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await requireRole("editor");
  const link = linkParam((await params).link);
  const { action: act } = await parseBody(req, action);

  const row = await withTransaction(async (db) => {
    const before = await queryOne<OpportunityRow>(
      `SELECT link, notified_at, reviewed_at, dismissed_at FROM opportunities WHERE link = $1 FOR UPDATE`,
      [link],
      db,
    );
    if (!before) throw new HttpError(404, "That opportunity no longer exists. Refresh the page.");
    const after = await queryOne<Pick<OpportunityRow, "link" | "notified_at" | "reviewed_at" | "dismissed_at">>(
      `UPDATE opportunities SET ${UPDATES[act]} WHERE link = $1
       RETURNING link, notified_at, reviewed_at, dismissed_at`,
      [link],
      db,
    );
    await writeAudit(db, { actor: user.email, entity: "opportunity", entityId: link, action: act, before, after });
    return after;
  });
  return ok(row ? await getOpportunity(row.link) : null);
});
