import { legacyRole, ROLES } from "../../src/domain/permissions";
import type { Role } from "../../src/types";
import { hashPassword, type User } from "./auth";
import type { D1Like } from "./db";

export { ROLES };

export function checkNewUser(b: Record<string, unknown>): string | null {
  if (typeof b.username !== "string" || !/^[a-z0-9._-]{3,32}$/i.test(b.username)) return "Username: 3–32 letters, digits, . _ -";
  if (typeof b.name !== "string" || !b.name.trim() || b.name.length > 60) return "Name is required (up to 60 characters)";
  if (!ROLES.includes(b.role as Role)) return "Unknown role";
  return checkPassword(b.password);
}

export function checkPassword(p: unknown): string | null {
  return typeof p === "string" && p.length >= 8 && p.length <= 200 ? null : "Password must be 8 to 200 characters";
}

export const listUsers = (db: D1Like) =>
  db.prepare("SELECT id, username, name, tier AS role FROM users ORDER BY username").bind().all<User>().then((r) => r.results);

export async function createUser(db: D1Like, b: Record<string, unknown>): Promise<"exists" | User> {
  const { salt, hash } = await hashPassword(b.password as string);
  const res = await db.prepare(
    "INSERT OR IGNORE INTO users (username, name, role, tier, pass_salt, pass_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind((b.username as string).trim(), (b.name as string).trim(), legacyRole(b.role as Role), b.role, salt, hash, new Date().toISOString()).run();
  if (res.meta.changes !== 1) return "exists";
  return (await db.prepare("SELECT id, username, name, tier AS role FROM users WHERE username = ?")
    .bind((b.username as string).trim()).first<User>())!;
}

export async function setPassword(db: D1Like, id: number, password: string): Promise<boolean> {
  const { salt, hash } = await hashPassword(password);
  const res = await db.prepare("UPDATE users SET pass_salt = ?, pass_hash = ?, failed = 0, locked_until = 0 WHERE id = ?")
    .bind(salt, hash, id).run();
  // A new password signs that person out everywhere.
  await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
  return res.meta.changes === 1;
}

export async function removeUser(db: D1Like, id: number): Promise<boolean> {
  await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
  const res = await db.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
  return res.meta.changes === 1;
}

export const roleOf = (db: D1Like, id: number) =>
  db.prepare("SELECT tier AS role FROM users WHERE id = ?").bind(id).first<{ role: Role }>().then((r) => r?.role ?? null);
