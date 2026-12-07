import { canDo } from "../../src/domain/permissions";
import { fail, ok, readJson, requireUser } from "../_lib/http";
import { applyAction, isAction, type Env } from "../_lib/store";

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  if (!isAction(body)) return fail("Unknown action", 400);
  if (!canDo(auth.user.role, body.type)) return fail("Not allowed", 403);
  try {
    return ok(await applyAction(env.DB, body, auth.user));
  } catch (e) {
    const conflict = e instanceof Error && e.message === "conflict";
    // Logged so Cloudflare Issues gets the cause and stack. A conflict is expected and just retried.
    if (!conflict) console.error(e);
    return fail(conflict ? "Busy, try again" : "Could not save", conflict ? 409 : 500);
  }
};
