import { z } from "zod";
import { FIT_HIGH, FIT_MEDIUM } from "../domain/ranking";
import { query, queryOne } from "./client";

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

export const opportunityQuery = z
  .object({
    q: z.string().trim().max(200).optional(),
    fit: z.enum(["high", "medium", "low"]).optional(),
    donor: z.string().trim().max(200).optional(),
    reported: z.enum(["yes", "no"]).optional(),
    deadline_from: isoDate.optional(),
    deadline_to: isoDate.optional(),
    hide_expired: bool.default(true),
    show_dismissed: bool.default(false),
    sort: z.enum(["fit", "deadline", "first_seen", "donor", "name"]).default("fit"),
    dir: z.enum(["asc", "desc"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().refine((n) => [25, 50, 100].includes(n)).default(25),
  })
  .strict();

export type OpportunityQuery = z.infer<typeof opportunityQuery>;

export interface OpportunityRow {
  link: string;
  page_url: string | null;
  source_id: number | null;
  source_name: string | null;
  opportunity_name: string;
  donor: string | null;
  category: string | null;
  sector: string | null;
  region: string | null;
  deadline: string | null;
  deadline_norm: string | null;
  grant_value: string | null;
  eligibility: string | null;
  summary: string | null;
  fit_reason: string | null;
  fit_score: number;
  is_expired: boolean;
  first_seen: string;
  updated_at: string;
  notified_at: string | null;
  reviewed_at: string | null;
  dismissed_at: string | null;
}

const SORTS: Record<OpportunityQuery["sort"], { expr: string; dir: "asc" | "desc" }> = {
  fit: { expr: "o.fit_score", dir: "desc" },
  deadline: { expr: "o.deadline_norm", dir: "asc" },
  first_seen: { expr: "o.first_seen", dir: "desc" },
  donor: { expr: "lower(o.payload->>'donor')", dir: "asc" },
  name: { expr: "lower(o.payload->>'opportunity_name')", dir: "asc" },
};

/** Builds the WHERE clause for a filter; every value is a bound parameter. */
function where(f: OpportunityQuery, today: string): { sql: string; params: unknown[] } {
  const c: string[] = [];
  const p: unknown[] = [];
  const add = (v: unknown) => {
    p.push(v);
    return `$${p.length}`;
  };
  if (!f.show_dismissed) c.push("o.dismissed_at IS NULL");
  if (f.hide_expired) {
    const t = add(today);
    c.push(`(o.deadline_norm >= ${t}::date OR (o.deadline_norm IS NULL AND coalesce(o.payload->>'is_expired','false') <> 'true'))`);
  }
  if (f.q) {
    const q = add(`%${f.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    c.push(
      `(o.payload->>'opportunity_name' ILIKE ${q} OR o.payload->>'donor' ILIKE ${q} OR o.payload->>'summary' ILIKE ${q}
        OR o.payload->>'sector' ILIKE ${q} OR o.payload->>'region' ILIKE ${q} OR o.link ILIKE ${q})`,
    );
  }
  if (f.fit === "high") c.push(`o.fit_score >= ${add(FIT_HIGH)}`);
  if (f.fit === "medium") c.push(`o.fit_score >= ${add(FIT_MEDIUM)} AND o.fit_score < ${add(FIT_HIGH)}`);
  if (f.fit === "low") c.push(`o.fit_score < ${add(FIT_MEDIUM)}`);
  if (f.donor) c.push(`o.payload->>'donor' = ${add(f.donor)}`);
  if (f.reported === "yes") c.push("o.notified_at IS NOT NULL");
  if (f.reported === "no") c.push("o.notified_at IS NULL");
  if (f.deadline_from) c.push(`o.deadline_norm >= ${add(f.deadline_from)}::date`);
  if (f.deadline_to) c.push(`o.deadline_norm <= ${add(f.deadline_to)}::date`);
  return { sql: c.length ? `WHERE ${c.join(" AND ")}` : "", params: p };
}

const SELECT = `
  o.link, o.page_url, o.source_id, s.name AS source_name,
  o.payload->>'opportunity_name' AS opportunity_name, o.payload->>'donor' AS donor,
  o.payload->>'category' AS category, o.payload->>'sector' AS sector, o.payload->>'region' AS region,
  o.payload->>'deadline' AS deadline, o.deadline_norm, o.payload->>'grant_value' AS grant_value,
  o.payload->>'eligibility' AS eligibility, o.payload->>'summary' AS summary, o.payload->>'fit_reason' AS fit_reason,
  o.fit_score, coalesce((o.payload->>'is_expired')::boolean, false) AS is_expired,
  o.first_seen, o.updated_at, o.notified_at, o.reviewed_at, o.dismissed_at`;

function orderBy(f: OpportunityQuery): string {
  const s = SORTS[f.sort];
  const dir = (f.dir ?? s.dir).toUpperCase();
  return `ORDER BY ${s.expr} ${dir} NULLS LAST, o.fit_score DESC, o.link ASC`;
}

export async function listOpportunities(
  f: OpportunityQuery,
  today: string,
): Promise<{ rows: OpportunityRow[]; total: number; page: number; pageSize: number }> {
  const w = where(f, today);
  const offset = (f.page - 1) * f.page_size;
  const [rows, count] = await Promise.all([
    query<OpportunityRow>(
      `SELECT ${SELECT} FROM opportunities o LEFT JOIN sources s ON s.id = o.source_id
       ${w.sql} ${orderBy(f)} LIMIT ${f.page_size} OFFSET ${offset}`,
      w.params,
    ),
    queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM opportunities o ${w.sql}`, w.params),
  ]);
  return { rows, total: count?.n ?? 0, page: f.page, pageSize: f.page_size };
}

export const EXPORT_LIMIT = 10_000;

export async function exportOpportunities(f: OpportunityQuery, today: string): Promise<OpportunityRow[]> {
  const w = where(f, today);
  return query<OpportunityRow>(
    `SELECT ${SELECT} FROM opportunities o LEFT JOIN sources s ON s.id = o.source_id
     ${w.sql} ${orderBy(f)} LIMIT ${EXPORT_LIMIT}`,
    w.params,
  );
}

export async function listDonors(): Promise<string[]> {
  return (
    await query<{ donor: string }>(
      `SELECT DISTINCT payload->>'donor' AS donor FROM opportunities
       WHERE dismissed_at IS NULL AND coalesce(payload->>'donor', '') <> '' ORDER BY 1 LIMIT 500`,
    )
  ).map((r) => r.donor);
}

export async function getOpportunity(link: string): Promise<OpportunityRow | null> {
  return queryOne<OpportunityRow>(
    `SELECT ${SELECT} FROM opportunities o LEFT JOIN sources s ON s.id = o.source_id WHERE o.link = $1`,
    [link],
  );
}
