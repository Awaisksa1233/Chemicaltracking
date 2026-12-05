import { userFromRequest, type User } from "./auth";
import type { Env } from "./db";

export const fail = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { "cache-control": "no-store" } });

export const ok = (body: unknown, headers?: HeadersInit) =>
  Response.json(body, { headers: { "cache-control": "no-store", ...headers } });

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The signed-in user, or the response to send instead. */
export async function requireUser(
  request: Request, env: Env, allow?: (role: User["role"]) => boolean,
): Promise<{ user: User } | { response: Response }> {
  if (request.method !== "GET" && request.headers.get("sec-fetch-site") === "cross-site") {
    return { response: fail("Cross-site request refused", 403) };
  }
  const user = await userFromRequest(env.DB, request);
  if (!user) return { response: fail("Sign in required", 401) };
  if (allow && !allow(user.role)) return { response: fail("Not allowed", 403) };
  return { user };
}
