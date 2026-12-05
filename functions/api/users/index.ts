import { fail, ok, readJson, requireUser } from "../../_lib/http";
import type { Env } from "../../_lib/db";
import { canManageRole, canManageUsers } from "../../../src/domain/permissions";
import type { Role } from "../../../src/types";
import { checkNewUser, createUser, listUsers } from "../../_lib/users";

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  // ?basic=1: just names, so anyone signed in can pick a person (for example to assign a task).
  if (new URL(request.url).searchParams.get("basic")) {
    const who = await requireUser(request, env);
    if ("response" in who) return who.response;
    return ok({ users: (await listUsers(env.DB)).map(({ id, name }) => ({ id, name })) });
  }
  const auth = await requireUser(request, env, canManageUsers);
  return "response" in auth ? auth.response : ok({ users: await listUsers(env.DB) });
};

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const auth = await requireUser(request, env, canManageUsers);
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  const problem = body ? checkNewUser(body) : "Body must be JSON";
  if (problem) return fail(problem, 400);
  if (!canManageRole(auth.user.role, body!.role as Role)) return fail("You cannot create an account with that role", 403);
  const created = await createUser(env.DB, body!);
  return created === "exists" ? fail("That username is taken", 409) : ok({ user: created });
};
