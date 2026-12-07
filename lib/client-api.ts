import type { ApiResult } from "./api";

export class ApiClientError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...rest.headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiClientError("Could not reach the server. Check your connection and try again.", 0);
  }
  if (res.status === 401) {
    window.location.href = `/login/sso?callbackUrl=${encodeURIComponent(window.location.pathname)}`;
    throw new ApiClientError("Your session has expired. Signing you in again…", 401);
  }
  let body: ApiResult<T>;
  try {
    body = (await res.json()) as ApiResult<T>;
  } catch {
    throw new ApiClientError(`The server returned an unexpected response (${res.status}).`, res.status);
  }
  if (!body.ok) throw new ApiClientError(body.error, res.status, body.fields);
  return body.data;
}
