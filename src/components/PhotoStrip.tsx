import { Camera, Image as ImageIcon, Trash2, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { downscale, uploadPhoto } from "../data/photos";
import { send } from "../data/ops";
import { siteTime, type Attachment, type EntityType } from "../domain/ops";
import { useStore } from "../store";
import { useConfirm, useModal } from "./Dialog";
import { LiveCamera } from "./PhotoField";
import { canOps } from "../domain/permissions";

/**
 * The photos on one record (task, issue, checklist item): thumbnails, add from camera or gallery, remove.
 * `onChange` runs after a photo is added or removed so the parent can reload.
 */
export function PhotoStrip({ photos, entityType, entityId, onChange, readOnly = false }: {
  photos: Attachment[]; entityType: EntityType; entityId: number; onChange: () => void; readOnly?: boolean;
}) {
  const { s, user, role, toast } = useStore();
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [big, setBig] = useState<Attachment>();
  const file = useRef<HTMLInputElement>(null);
  const { confirm } = useConfirm();

  const attach = async (blob: Blob) => {
    setBusy(true);
    setFailed(false);
    try {
      const url = await uploadPhoto(blob);
      const r = await send("/api/ops/attachments", "POST", { entityType, entityId, url });
      if (!r.ok) throw new Error(r.error);
      onChange();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const fromCamera = async (dataUrl: string) => {
    setCamera(false);
    await attach(await (await fetch(dataUrl)).blob());
  };

  const fromFiles = async (list: FileList | null) => {
    const picked = [...(list ?? [])];
    if (file.current) file.current.value = "";
    for (const f of picked) {
      try { await attach(await downscale(f)); } catch { setFailed(true); }
    }
  };

  const remove = async (p: Attachment) => {
    if (!(await confirm(s.ops.photos.removeConfirm))) return;
    setBig(undefined);
    const r = await send(`/api/ops/attachments/${p.id}`, "DELETE");
    if (r.ok) onChange(); else toast(r.error || s.ops.failed);
  };

  const mayRemove = (p: Attachment) => !readOnly && (canOps(role, "anyEdit") || p.byId === user?.id);

  return (
    <div className="space-y-2">
      <span className="label">{s.ops.photos.title}</span>
      {photos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <button key={p.id} type="button" aria-label={s.ops.photos.open} onClick={() => setBig(p)}
              className="h-20 w-20 overflow-hidden rounded-xl border border-line bg-page">
              <img src={p.url} alt={p.caption || s.photo.alt} loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => setCamera(true)} className="btn btn-outline">
            <Camera className="h-4 w-4" aria-hidden="true" />{s.ops.photos.add}
          </button>
          <button type="button" disabled={busy} onClick={() => file.current?.click()} className="btn btn-outline">
            <ImageIcon className="h-4 w-4" aria-hidden="true" />{s.ops.photos.gallery}
          </button>
          <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => void fromFiles(e.target.files)} />
        </div>
      )}
      {busy && <p role="status" className="text-sm font-bold text-muted">{s.ops.photos.uploading}</p>}
      {failed && <p role="alert" className="text-sm font-bold text-crit">{s.ops.photos.failed}</p>}
      {camera && <LiveCamera onClose={() => setCamera(false)} onCapture={(d) => void fromCamera(d)} />}
      {big && (
        <Lightbox photo={big} onClose={() => setBig(undefined)} label={s.ops.photos.title}>
          <div className="text-sm text-white">{big.by} · <span className="num">{siteTime(big.at)}</span></div>
          <div className="flex gap-2">
            <button type="button" autoFocus onClick={() => setBig(undefined)} className="btn border border-white/40 text-white">
              <X className="h-4 w-4" aria-hidden="true" />{s.ops.photos.close}
            </button>
            {mayRemove(big) && (
              <button type="button" onClick={() => void remove(big)} className="btn bg-red-700 text-white">
                <Trash2 className="h-4 w-4" aria-hidden="true" />{s.ops.photos.remove}
              </button>
            )}
          </div>
        </Lightbox>
      )}
    </div>
  );
}

/** Full-size photo viewer; traps focus, closes on Escape and returns focus to the thumbnail. */
function Lightbox({ photo, onClose, label, children }: { photo: Attachment; onClose: () => void; label: string; children: ReactNode }) {
  const { s } = useStore();
  const box = useRef<HTMLDivElement>(null);
  useModal(box, onClose);
  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label={label}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 bg-black/90 p-3">
      <img src={photo.url} alt={photo.caption || s.photo.alt} className="max-h-[80vh] max-w-full rounded-xl" />
      {children}
    </div>
  );
}
