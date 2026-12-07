import { query } from "./client";

export interface SourceRow {
  id: number;
  name: string;
  url: string;
  domain: string;
  active: boolean;
  note: string | null;
  last_ok_at: string | null;
  opportunity_count: number;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

export const SOURCE_COLUMNS = `
  s.id, s.name, s.url, s.domain, s.active, s.note, s.last_ok_at, s.created_at, s.updated_at, s.updated_by,
  (SELECT count(*)::int FROM opportunities o WHERE o.source_id = s.id) AS opportunity_count`;

export async function listSources(): Promise<SourceRow[]> {
  return query<SourceRow>(`SELECT ${SOURCE_COLUMNS} FROM sources s ORDER BY lower(s.name), s.id`);
}

export interface RecipientRow {
  id: number;
  email: string;
  name: string | null;
  active: boolean;
  created_at: string;
  created_by: string | null;
}

export async function listRecipients(): Promise<RecipientRow[]> {
  return query<RecipientRow>(
    "SELECT id, email, name, active, created_at, created_by FROM recipients ORDER BY lower(email)",
  );
}
