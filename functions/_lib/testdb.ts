/// <reference types="node" />
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1Like, Env } from "./db";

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
          run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...v).changes) } }),
        };
      },
    }),
  };
  return { DB, ...extra };
}
