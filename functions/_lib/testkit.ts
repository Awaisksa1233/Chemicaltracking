/** Test helpers: an environment with a manager and a shift lead already signed in. */
import { onRequestPost as login } from "../api/login";
import { onRequestPost as addUser } from "../api/users/index";
import { testEnv } from "./testdb";

const ORIGIN = "https://app.test";

export type Handler = (ctx: { request: Request; env: ReturnType<typeof testEnv>; params: { id: string } }) => Promise<Response>;

export async function team() {
  const env = testEnv({ ADMIN_PASSWORD: "admin-pass-1" });
  const json = (path: string, method: string, body: unknown, cookie: string) =>
    new Request(ORIGIN + path, { method, headers: { "content-type": "application/json", cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  const signIn = async (username: string, password: string) =>
    (await login({ request: json("/api/login", "POST", { username, password }, ""), env })).headers.get("set-cookie")!.split(";")[0];
  const manager = await signIn("admin", "admin-pass-1");
  const people: Record<string, { id: number; cookie: string }> = {};
  for (const username of ["khalid", "sara"]) {
    const res = await addUser({ request: json("/api/users", "POST", { username, name: username, role: "team_leader", password: "shift-pass-1" }, manager), env });
    people[username] = { id: ((await res.json()) as { user: { id: number } }).user.id, cookie: await signIn(username, "shift-pass-1") };
  }
  /** Call an endpoint handler as `cookie`; returns status and JSON body. */
  const call = async (handler: Handler | undefined, method: string, path: string, cookie: string, body?: unknown) => {
    const id = /\/(\d+)(?:\?|$)/.exec(path)?.[1] ?? "";
    const res = await handler!({ request: json(path, method, body, cookie), env, params: { id } });
    return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  return { env, manager, khalid: people.khalid, sara: people.sara, call };
}
