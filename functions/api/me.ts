import { ok, requireUser } from "../_lib/http";
import type { Env } from "../_lib/store";

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const auth = await requireUser(request, env);
  return "response" in auth ? auth.response : ok({ user: auth.user });
};
