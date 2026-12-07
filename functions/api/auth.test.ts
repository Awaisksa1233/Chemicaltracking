/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { testEnv } from "../_lib/testdb";
import { onRequestPost as action } from "./action";
import { onRequestGet as data } from "./data";
import { onRequestPost as login } from "./login";
import { onRequestPost as logout } from "./logout";
import { onRequestGet as me } from "./me";
import { onRequestDelete as del, onRequestPatch as patch } from "./users/[id]";
import { onRequestGet as listUsers, onRequestPost as addUser } from "./users/index";

const URL_ = "https://app.test";
const post = (path: string, body: unknown, cookie = "") =>
  new Request(URL_ + path, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
const get = (path: string, cookie = "") => new Request(URL_ + path, { headers: { cookie } });

async function setup() {
  const env = testEnv({ ADMIN_PASSWORD: "admin-pass-1" });
  const signIn = async (username: string, password: string) => {
    const res = await login({ request: post("/api/login", { username, password }), env });
    const cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
    return { res, cookie };
  };
  const admin = await signIn("admin", "admin-pass-1");
  const created = await addUser({
    request: post("/api/users", { username: "khalid", name: "Khalid", role: "team_leader", password: "shift-pass-1" }, admin.cookie), env,
  });
  expect(created.status).toBe(200);
  const shift = await signIn("khalid", "shift-pass-1");
  return { env, signIn, admin: admin.cookie, shift: shift.cookie };
}

describe("login", () => {
  it("creates the first manager from ADMIN_PASSWORD and sets a protected cookie", async () => {
    const env = testEnv({ ADMIN_PASSWORD: "admin-pass-1" });
    const res = await login({ request: post("/api/login", { username: "admin", password: "admin-pass-1" }), env });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect((await res.json() as { user: { role: string } }).user.role).toBe("owner");
  });

  it("does nothing without ADMIN_PASSWORD, and rejects wrong passwords", async () => {
    const env = testEnv();
    expect((await login({ request: post("/api/login", { username: "admin", password: "x" }), env })).status).toBe(401);
    const { env: e2 } = await setup();
    expect((await login({ request: post("/api/login", { username: "admin", password: "wrong" }), env: e2 })).status).toBe(401);
  });

  it("locks an account after five wrong passwords, even for the right one", async () => {
    const { env } = await setup();
    for (let i = 0; i < 5; i++) await login({ request: post("/api/login", { username: "khalid", password: "bad" }), env });
    const res = await login({ request: post("/api/login", { username: "khalid", password: "shift-pass-1" }), env });
    expect(res.status).toBe(429);
  });

  it("signs out: the cookie stops working", async () => {
    const { env, shift } = await setup();
    expect((await me({ request: get("/api/me", shift), env })).status).toBe(200);
    await logout({ request: post("/api/logout", {}, shift), env });
    expect((await me({ request: get("/api/me", shift), env })).status).toBe(401);
  });
});

describe("access", () => {
  it("requires sign-in for data and actions", async () => {
    const { env } = await setup();
    expect((await data({ request: get("/api/data"), env })).status).toBe(401);
    expect((await action({ request: post("/api/action", { type: "ackAlert", id: "a" }), env })).status).toBe(401);
  });

  it("lets a shift lead record work but not change setup", async () => {
    const { env, shift, admin } = await setup();
    expect((await data({ request: get("/api/data", shift), env })).status).toBe(200);
    const ok = await action({ request: post("/api/action", { type: "ackAlert", id: "none" }, shift), env });
    expect(ok.status).toBe(200);
    for (const a of [
      { type: "updateTank", id: "t1", patch: { capacity: 10 } },
      { type: "resolveAlert", id: "x", note: "" },
      { type: "replace", data: {} },
    ]) {
      expect((await action({ request: post("/api/action", a, shift), env })).status).toBe(403);
    }
    const asManager = await action({ request: post("/api/action", { type: "updateTank", id: "t1", patch: { capacity: 10 } }, admin), env });
    expect(asManager.status).toBe(200);
  });

  it("records the signed-in name on a refill, not the typed one", async () => {
    const { env, shift } = await setup();
    const res = await action({
      request: post("/api/action", { type: "refill", tankId: "t1", litres: 5, cars: 100, by: "Someone Else" }, shift), env,
    });
    const { data: d } = await res.json() as { data: { cycles: { tankId: string; refilledBy: string }[] } };
    expect(d.cycles.filter((c) => c.tankId === "t1").at(-1)!.refilledBy).toBe("Khalid");
  });

  it("refuses cross-site posts", async () => {
    const { env, admin } = await setup();
    const req = post("/api/action", { type: "ackAlert", id: "a" }, admin);
    req.headers.set("sec-fetch-site", "cross-site");
    expect((await action({ request: req, env })).status).toBe(403);
  });
});

describe("user management", () => {
  it("is manager only", async () => {
    const { env, shift, admin } = await setup();
    expect((await listUsers({ request: get("/api/users", shift), env })).status).toBe(403);
    const list = await (await listUsers({ request: get("/api/users", admin), env })).json() as { users: { username: string }[] };
    expect(list.users.map((u) => u.username)).toEqual(["admin", "khalid"]);
    const noHash = JSON.stringify(list);
    expect(noHash).not.toMatch(/hash|salt/);
  });

  it("validates new users and rejects duplicates", async () => {
    const { env, admin } = await setup();
    const bad = await addUser({ request: post("/api/users", { username: "a", name: "A", role: "team_leader", password: "longenough" }, admin), env });
    expect(bad.status).toBe(400);
    const short = await addUser({ request: post("/api/users", { username: "sara", name: "Sara", role: "team_leader", password: "short" }, admin), env });
    expect(short.status).toBe(400);
    const dup = await addUser({ request: post("/api/users", { username: "KHALID", name: "K", role: "team_leader", password: "longenough" }, admin), env });
    expect(dup.status).toBe(409);
  });

  it("limits account management by role: only an Owner can create or remove an Owner", async () => {
    const { env, admin, signIn } = await setup();
    const make = (username: string, role: string, cookie: string) =>
      addUser({ request: post("/api/users", { username, name: username, role, password: "longenough" }, cookie), env });
    expect((await make("opsmgr", "operations_manager", admin)).status).toBe(200);
    expect((await make("bizmgr", "business_manager", admin)).status).toBe(200);
    expect((await make("crew1", "crew", admin)).status).toBe(200);
    const ops = (await signIn("opsmgr", "longenough")).cookie;
    const biz = (await signIn("bizmgr", "longenough")).cookie;
    expect((await make("owner2", "owner", ops)).status).toBe(403);
    expect((await make("owner2", "owner", admin)).status).toBe(200);
    expect((await make("ops2", "operations_manager", biz)).status).toBe(403);
    expect((await make("sup1", "supervisor", biz)).status).toBe(200);
    const crew = (await signIn("crew1", "longenough")).cookie;
    expect((await make("x1234", "crew", crew)).status).toBe(403);
    const users = await (await listUsers({ request: get("/api/users", admin), env })).json() as { users: { id: number; username: string }[] };
    const owner2 = users.users.find((u) => u.username === "owner2")!;
    const res = await del({ request: new Request(URL_ + `/api/users/${owner2.id}`, { method: "DELETE", headers: { cookie: ops } }), env, params: { id: String(owner2.id) } });
    expect(res.status).toBe(403);
  });

  it("gives an upgraded install its Owner: the admin account, once", async () => {
    const { env } = await setup();
    const tier = async () => (await env.DB.prepare("SELECT tier FROM users WHERE username = 'admin'").bind().first<{ tier: string }>())!.tier;
    await env.DB.prepare("UPDATE users SET tier = 'operations_manager' WHERE username = 'admin'").bind().run(); // as 0007 leaves it
    const promote = readFileSync("migrations/0008_owner.sql", "utf8").replace(/^--.*$/gm, "");
    await env.DB.prepare(promote).bind().run();
    expect(await tier()).toBe("owner");
  });

  it("a password reset signs that person out; removal deletes them; you cannot remove yourself", async () => {
    const { env, shift, admin, signIn } = await setup();
    const users = await (await listUsers({ request: get("/api/users", admin), env })).json() as { users: { id: number; username: string }[] };
    const khalid = users.users.find((u) => u.username === "khalid")!;
    const adminUser = users.users.find((u) => u.username === "admin")!;

    const reset = await patch({ request: new Request(URL_ + "/x", { method: "PATCH", headers: { cookie: admin, "content-type": "application/json" }, body: JSON.stringify({ password: "brand-new-pass" }) }), env, params: { id: String(khalid.id) } });
    expect(reset.status).toBe(200);
    expect((await me({ request: get("/api/me", shift), env })).status).toBe(401);
    expect((await signIn("khalid", "brand-new-pass")).res.status).toBe(200);

    const self = await del({ request: new Request(URL_ + "/x", { method: "DELETE", headers: { cookie: admin } }), env, params: { id: String(adminUser.id) } });
    expect(self.status).toBe(400);
    const gone = await del({ request: new Request(URL_ + "/x", { method: "DELETE", headers: { cookie: admin } }), env, params: { id: String(khalid.id) } });
    expect(gone.status).toBe(200);
    expect((await signIn("khalid", "brand-new-pass")).res.status).toBe(401);
  });
});
