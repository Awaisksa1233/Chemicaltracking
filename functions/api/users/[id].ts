import { fail, ok, readJson, requireUser } from "../../_lib/http";
import type { Env } from "../../_lib/db";
import { checkPassword, removeUser, setPassword } from "../../_lib/users";

type Ctx = { request: Request; env: Env; params: { id: string } };

/** PATCH { password } — reset a password. */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, "manager");
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  const problem = checkPassword(body?.password);
  if (problem) return fail(problem, 400);
  return (await setPassword(env.DB, Number(params.id), body!.password as string)) ? ok({ ok: true }) : fail("No such user", 404);
};

export const onRequestDelete = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, "manager");
  if ("response" in auth) return auth.response;
  if (auth.user.id === Number(params.id)) return fail("You cannot remove your own account", 400);
  return (await removeUser(env.DB, Number(params.id))) ? ok({ ok: true }) : fail("No such user", 404);
};
