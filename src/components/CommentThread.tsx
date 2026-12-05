import { Send, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../data/repository";
import { send } from "../data/ops";
import { siteTime, type Comment, type EntityType } from "../domain/ops";
import { useStore } from "../store";
import { useConfirm } from "./Dialog";
import { canOps } from "../domain/permissions";

export function CommentThread({ entityType, entityId, onChange }: { entityType: EntityType; entityId: number; onChange?: () => void }) {
  const { s, user, role, toast } = useStore();
  const [list, setList] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const { confirm } = useConfirm();

  const load = useCallback(async () => {
    const r = await api<{ comments: Comment[] }>(`/api/ops/comments?type=${entityType}&id=${entityId}`);
    if (r.kind === "reply" && r.ok) setList(r.body.comments);
  }, [entityType, entityId]);
  useEffect(() => { void load(); }, [load]);

  const add = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    const r = await send<{ comments: Comment[] }>("/api/ops/comments", "POST", { entityType, entityId, body });
    setBusy(false);
    if (!r.ok) return toast(r.error || s.ops.failed);
    setList(r.body.comments);
    setBody("");
    onChange?.();
  };

  const remove = async (c: Comment) => {
    if (!(await confirm(s.ops.comments.removeConfirm))) return;
    const r = await send(`/api/ops/comments/${c.id}`, "DELETE");
    if (!r.ok) return toast(r.error || s.ops.failed);
    await load();
    onChange?.();
  };

  return (
    <div className="space-y-2">
      <span className="label">{s.ops.comments.title}</span>
      {!list.length && <p className="text-sm text-muted">{s.ops.comments.none}</p>}
      <ul className="space-y-2">
        {list.map((c) => (
          <li key={c.id} className="rounded-xl bg-page p-3 text-sm">
            <div className="flex items-center justify-between gap-2 text-xs text-muted">
              <span><span className="font-bold text-body">{c.by}</span> · <span className="num">{siteTime(c.at)}</span></span>
              {(canOps(role, "anyEdit") || c.byId === user?.id) && (
                <button type="button" aria-label={s.ops.delete} onClick={() => void remove(c)} className="tap -my-2 inline-flex items-center justify-center"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
              )}
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words">{c.body}</p>
          </li>
        ))}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} placeholder={s.ops.comments.placeholder}
          aria-label={s.ops.comments.title} className="field min-w-0 flex-1 text-sm font-normal" />
        <button type="submit" disabled={busy || !body.trim()} className="btn btn-primary" aria-label={s.ops.comments.send}><Send className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" /></button>
      </form>
    </div>
  );
}
