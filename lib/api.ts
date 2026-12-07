import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError } from "./errors";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; fields?: Record<string, string> };

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json<ApiResult<T>>({ ok: true, data }, init);
}

export function fail(status: number, error: string, fields?: Record<string, string>) {
  return NextResponse.json<ApiResult<never>>({ ok: false, error, ...(fields ? { fields } : {}) }, { status });
}

function zodFields(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "_";
    out[key] ??= issue.message;
  }
  return out;
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wraps a route handler so thrown HttpErrors, Zod errors and Postgres constraint errors become JSON. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) {
        return fail(err.status, err.message, err.details as Record<string, string> | undefined);
      }
      if (err instanceof z.ZodError) {
        return fail(400, "Some fields need attention.", zodFields(err));
      }
      const pgCode = (err as { code?: string }).code;
      if (pgCode === "23505") return fail(409, "That value is already in use.");
      console.error("[api]", req.method, new URL(req.url).pathname, err);
      return fail(500, "Something went wrong on the server. Try again, and check the server logs if it persists.");
    }
  };
}

export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new HttpError(400, "Request body must be JSON.");
  }
  return schema.parse(json);
}

export function parseQuery<S extends z.ZodType>(req: Request, schema: S): z.infer<S> {
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  return schema.parse(params);
}

export const idParam = z.coerce.number().int().positive();
