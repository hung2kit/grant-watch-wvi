import pg from "pg";
import { loadEnv } from "../lib/env";

/** Creates (if needed) and migrates a separate `<db>_test` database; integration tests never touch the real one. */
export default async function setup() {
  loadEnv();
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL must be set to run integration tests");
  const url = new URL(base);
  const testDb = `${url.pathname.slice(1)}_test`;
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [testDb]);
  if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${testDb}"`);
  await admin.end();

  url.pathname = `/${testDb}`;
  process.env.DATABASE_URL = url.toString();
  process.env.GW_TEST_DATABASE_URL = url.toString();
  const { migrate } = await import("../lib/db/migrate");
  const { closePool } = await import("../lib/db/client");
  await migrate(() => {});
  await closePool();
}
