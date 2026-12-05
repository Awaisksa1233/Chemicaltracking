import { ok, requireUser } from "../_lib/http";
import { readSnapshot, type Env } from "../_lib/store";

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  return ok(await readSnapshot(env.DB));
};
