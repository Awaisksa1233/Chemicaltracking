/** The small part of Cloudflare D1 used here, so tests can run against another SQLite. */
export interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results: T[] }>;
      run(): Promise<{ meta: { changes: number; last_row_id: number } }>;
    };
  };
}

/** The small part of Cloudflare R2 used here, so tests can use an in-memory bucket. */
export interface R2Like {
  put(key: string, body: ReadableStream | ArrayBuffer | string | null, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string }; size: number } | null>;
  delete(key: string): Promise<unknown>;
}

export interface Env {
  DB: D1Like;
  /** Photo bucket. */
  PHOTOS: R2Like;
  /** Secret. Used once, to create the first manager ("admin") when there are no users. */
  ADMIN_PASSWORD?: string;
}
