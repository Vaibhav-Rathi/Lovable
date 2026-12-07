// Tiny helper for calling our api from the browser.
// credentials: "include" = send our login cookie along (api runs on another port/domain).
import type { ApiError } from "@repo/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/** An error from the api, with its HTTP status (401, 409, 429...). */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      credentials: "include",
      headers: init.body ? { "Content-Type": "application/json" } : undefined,
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiRequestError("Can't reach the server. Check your connection.", 0);
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiRequestError((json as ApiError).error ?? `Request failed (${res.status})`, res.status);
  return json as T;
}

/** Turn any thrown value (api error, zod validation error...) into a short message. */
export function errorMessage(err: unknown) {
  const issues = (err as { issues?: { message: string }[] })?.issues;
  if (issues?.[0]) return issues[0].message;
  return err instanceof Error ? err.message : "Something went wrong.";
}
