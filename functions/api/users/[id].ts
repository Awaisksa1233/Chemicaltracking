import { fail, ok, readJson, requireUser } from "../../_lib/http";
import type { Env } from "../../_lib/db";
import { canManageRole, canManageUsers } from "../../../src/domain/permissions";
import { checkPassword, removeUser, roleOf, setPassword } from "../../_lib/users";

type Ctx = { request: Request; env: Env; params: { id: string } };

/** PATCH { password } — reset a password. */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, canManageUsers);
  if ("response" in auth) return auth.response;
  const target = await roleOf(env.DB, Number(params.id));
  if (!target) return fail("No such user", 404);
  if (auth.user.id !== Number(params.id) && !canManageRole(auth.user.role, target)) return fail("Not allowed", 403);
  const body = await readJson(request);
  const problem = checkPassword(body?.password);
  if (problem) return fail(problem, 400);
  return (await setPassword(env.DB, Number(params.id), body!.password as string)) ? ok({ ok: true }) : fail("No such user", 404);
};

export const onRequestDelete = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, canManageUsers);
  if ("response" in auth) return auth.response;
  const target = await roleOf(env.DB, Number(params.id));
  if (!target) return fail("No such user", 404);
  if (!canManageRole(auth.user.role, target)) return fail("Not allowed", 403);
  if (auth.user.id === Number(params.id)) return fail("You cannot remove your own account", 400);
  return (await removeUser(env.DB, Number(params.id))) ? ok({ ok: true }) : fail("No such user", 404);
};
