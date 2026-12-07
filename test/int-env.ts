import { loadEnv } from "../lib/env";

loadEnv();
const url = new URL(process.env.DATABASE_URL!);
if (!url.pathname.endsWith("_test")) url.pathname = `${url.pathname}_test`;
process.env.DATABASE_URL = url.toString();
