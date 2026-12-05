/** The small part of Cloudflare D1 used here, so tests can run against another SQLite. */
export interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results: T[] }>;
      run(): Promise<{ meta: { changes: number } }>;
    };
  };
}

export interface Env {
  DB: D1Like;
  /** Secret. Used once, to create the first manager ("admin") when there are no users. */
  ADMIN_PASSWORD?: string;
}
