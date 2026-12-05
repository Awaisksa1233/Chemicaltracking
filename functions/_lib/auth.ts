import type { Role } from "../../src/types";
import type { D1Like } from "./db";

export interface User {
  id: number;
  username: string;
  name: string;
  role: Role;
}

// Workers allow at most 100 000 PBKDF2 iterations.
const ITERATIONS = 100_000;
const COOKIE = "rw_session";
export const SESSION_SECONDS = 14 * 24 * 3600;
export const MAX_FAILED = 5;
export const LOCK_SECONDS = 300;

export const now = () => Math.floor(Date.now() / 1000);

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (text: string) => new Uint8Array((text.match(/../g) ?? []).map((h) => parseInt(h, 16)));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, key, 256);
  return hex(bits);
}

export async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: await derive(password, salt) };
}

export async function checkPassword(password: string, salt: string, hash: string): Promise<boolean> {
  const candidate = await derive(password, unhex(salt));
  // Compare every character so the time does not reveal how much matched.
  let diff = candidate.length ^ hash.length;
  for (let i = 0; i < candidate.length; i++) diff |= candidate.charCodeAt(i) ^ (hash.charCodeAt(i) || 0);
  return diff === 0;
}

async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export async function createSession(db: D1Like, userId: number): Promise<string> {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256(token), userId, now() + SESSION_SECONDS).run();
  return token;
}

function tokenFrom(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE) return rest.join("=") || null;
  }
  return null;
}

export async function userFromRequest(db: D1Like, request: Request): Promise<User | null> {
  const token = tokenFrom(request);
  if (!token) return null;
  return db.prepare(
    `SELECT u.id, u.username, u.name, u.tier AS role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(await sha256(token), now()).first<User>();
}

export async function endSession(db: D1Like, request: Request): Promise<void> {
  const token = tokenFrom(request);
  if (token) await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
}

export function sessionCookie(request: Request, token: string, maxAge = SESSION_SECONDS): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
