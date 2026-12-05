import { Camera, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useStore } from "../store";

const MAX_SIDE = 1000;

/** The current video frame as a small JPEG, so it fits in the demo's browser storage. */
function grab(video: HTMLVideoElement): string {
  const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.7);
}

type CameraError = "denied" | "unavailable";

/** Full-screen live view. The camera is on only while this is mounted. */
export function LiveCamera({ onCapture, onClose }: { onCapture: (photo: string) => void; onClose: () => void }) {
  const { s } = useStore();
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<CameraError>();

  useEffect(() => {
    let stream: MediaStream | undefined;
    let closed = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());

    // `mediaDevices` is missing on pages that are not https or localhost.
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("unavailable");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((s) => {
        stream = s;
        // Permission can be granted after the view was already closed.
        if (closed) stop();
        else video.current!.srcObject = s;
      })
      .catch((e: DOMException) => !closed && setError(e.name === "NotAllowedError" ? "denied" : "unavailable"));

    return () => {
      closed = true;
      stop();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={s.photo.camera} className="fixed inset-0 z-[70] flex flex-col bg-black p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-white">
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        {error ? (
          <div role="alert" className="max-w-sm rounded-xl bg-red-700 p-4 text-center text-base font-bold text-white">
            {s.photo[error]}
          </div>
        ) : (
          <>
            {!ready && <div className="absolute text-sm font-bold">{s.photo.starting}</div>}
            <video ref={video} autoPlay playsInline muted onLoadedData={() => setReady(true)} className="max-h-full max-w-full rounded-xl" />
          </>
        )}
      </div>
      <div className="mx-auto flex w-full max-w-md gap-3 pt-3">
        <button type="button" autoFocus onClick={onClose} className="btn flex-1 border border-white/40">
          <X className="h-5 w-5" />
          {s.photo.cancel}
        </button>
        {!error && (
          <button type="button" disabled={!ready} onClick={() => onCapture(grab(video.current!))} className="btn btn-primary flex-[2] text-lg">
            <Camera className="h-6 w-6" />
            {s.photo.capture}
          </button>
        )}
      </div>
    </div>
  );
}

/** `onBusyChange` tells the parent an upload is running, so it can hold its submit until the photo is in. */
export function PhotoField({ value, onChange, onBusyChange }: {
  value?: string; onChange: (photo?: string) => void; onBusyChange?: (busy: boolean) => void;
}) {
  const { s, synced } = useStore();
  const [open, setOpen] = useState(false);
  const [busy, setBusyState] = useState(false);
  const [failed, setFailed] = useState(false);
  const setBusy = (b: boolean) => { setBusyState(b); onBusyChange?.(b); };

  // With a server the photo is stored there and only its path is kept; without one it stays a data URL.
  const keep = async (photo: string) => {
    setOpen(false);
    if (!synced) return onChange(photo);
    setBusy(true);
    setFailed(false);
    try {
      const blob = await (await fetch(photo)).blob();
      const res = await fetch("/api/photo", { method: "POST", headers: { "content-type": blob.type }, body: blob });
      if (!res.ok) throw new Error(String(res.status));
      onChange(((await res.json()) as { url: string }).url);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <span className="label">{s.photo.label}</span>
      {value && <img src={value} alt={s.photo.alt} className="max-h-60 rounded-xl border border-line" />}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => setOpen(true)} className="btn btn-outline">
          <Camera className="h-4 w-4" />
          {value ? s.photo.replace : s.photo.add}
        </button>
        {value && (
          <button type="button" onClick={() => onChange(undefined)} className="btn btn-outline">
            <Trash2 className="h-4 w-4" />
            {s.photo.remove}
          </button>
        )}
      </div>
      {busy && <p role="status" className="text-sm font-bold text-muted">{s.photo.uploading}</p>}
      {failed && <p role="alert" className="text-sm font-bold text-crit">{s.photo.uploadFailed}</p>}
      {open && (
        <LiveCamera
          onClose={() => setOpen(false)}
          onCapture={keep}
        />
      )}
    </div>
  );
}
