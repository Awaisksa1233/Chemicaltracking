import type { ReactNode } from "react";
import { useStore } from "../store";

/** The ops screens need the server. Without one (plain `npm run dev`), say so instead of failing. */
export function OpsGate({ children }: { children: ReactNode }) {
  const { synced, s } = useStore();
  if (!synced) return <div className="card p-6 text-center text-muted">{s.ops.needsServer}</div>;
  return <>{children}</>;
}

export function Loading({ error, retry }: { error: boolean; retry: () => void }) {
  const { s } = useStore();
  return error ? (
    <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 p-5 font-bold text-crit">
      {s.ops.loadFailed}
      <button type="button" onClick={retry} className="btn btn-outline">{s.ops.retry}</button>
    </div>
  ) : (
    <div className="card p-6 text-center text-muted">{s.ops.loading}</div>
  );
}
