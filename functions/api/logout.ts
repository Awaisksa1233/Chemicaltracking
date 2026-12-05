import { endSession, sessionCookie } from "../_lib/auth";
import type { Env } from "../_lib/db";
import { ok } from "../_lib/http";

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  await endSession(env.DB, request);
  return ok({ ok: true }, { "set-cookie": sessionCookie(request, "", 0) });
};
