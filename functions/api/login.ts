import {
  checkPassword, createSession, hashPassword, LOCK_SECONDS, MAX_FAILED, now, sessionCookie, type User,
} from "../_lib/auth";
import type { Env } from "../_lib/db";
import { fail, ok, readJson } from "../_lib/http";

interface Row extends User {
  pass_salt: string;
  pass_hash: string;
  failed: number;
  locked_until: number;
}

// Hashing a throwaway password for unknown names keeps the response time the same.
let decoy: Promise<{ salt: string; hash: string }> | undefined;

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const body = await readJson(request);
  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || !password) return fail("Enter a username and password", 400);

  // First sign-in on an empty install: the ADMIN_PASSWORD secret creates the first manager.
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM users").bind().first<{ n: number }>();
  if (count?.n === 0 && env.ADMIN_PASSWORD) {
    const { salt, hash } = await hashPassword(env.ADMIN_PASSWORD);
    await env.DB.prepare(
      "INSERT OR IGNORE INTO users (username, name, role, tier, pass_salt, pass_hash, created_at) VALUES ('admin', 'Admin', 'manager', 'owner', ?, ?, ?)",
    ).bind(salt, hash, new Date().toISOString()).run();
  }

  const row = await env.DB.prepare("SELECT id, username, name, tier AS role, pass_salt, pass_hash, failed, locked_until FROM users WHERE username = ?").bind(username).first<Row>();
  if (row && row.locked_until > now()) return fail("Too many attempts. Try again in a few minutes.", 429);

  let valid = false;
  if (row) {
    valid = await checkPassword(password, row.pass_salt, row.pass_hash);
  } else {
    decoy ??= hashPassword("decoy-password");
    const d = await decoy;
    await checkPassword(password, d.salt, d.hash);
  }

  if (!row || !valid) {
    if (row) {
      const lock = row.failed + 1 >= MAX_FAILED;
      await env.DB.prepare("UPDATE users SET failed = ?, locked_until = ? WHERE id = ?")
        .bind(lock ? 0 : row.failed + 1, lock ? now() + LOCK_SECONDS : 0, row.id).run();
    }
    return fail("Wrong username or password", 401);
  }

  await env.DB.prepare("UPDATE users SET failed = 0, locked_until = 0 WHERE id = ?").bind(row.id).run();
  const token = await createSession(env.DB, row.id);
  const user: User = { id: row.id, username: row.username, name: row.name, role: row.role };
  return ok({ user }, { "set-cookie": sessionCookie(request, token) });
};
