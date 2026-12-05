/// <reference types="node" />
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1Like, Env, R2Like } from "./db";

/** A D1-shaped wrapper over an in-memory SQLite with the real migrations applied. */
export function testEnv(extra: Partial<Env> = {}): Env {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync("migrations").sort()) sqlite.exec(readFileSync(`migrations/${file}`, "utf8"));
  const DB: D1Like = {
    prepare: (sql) => ({
      bind: (...values) => {
        const v = values as SQLInputValue[];
        return {
          first: async <T>() => ((sqlite.prepare(sql).get(...v) as T | undefined) ?? null),
          all: async <T>() => ({ results: sqlite.prepare(sql).all(...v) as T[] }),
          run: async () => {
            const r = sqlite.prepare(sql).run(...v);
            return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
          },
        };
      },
    }),
  };
  return { DB, PHOTOS: testBucket(), ...extra };
}

/** An in-memory stand-in for an R2 bucket. */
export function testBucket(): R2Like {
  const files = new Map<string, { bytes: Uint8Array; contentType?: string }>();
  return {
    put: async (key, body, options) => {
      const bytes = new Uint8Array(await new Response(body ?? "").arrayBuffer());
      files.set(key, { bytes, contentType: options?.httpMetadata?.contentType });
    },
    delete: async (key) => { files.delete(key); },
    get: async (key) => {
      const file = files.get(key);
      if (!file) return null;
      return { body: new Response(file.bytes as unknown as BodyInit).body!, httpMetadata: { contentType: file.contentType }, size: file.bytes.length };
    },
  };
}
