import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useStore } from "../store";
import { useModal } from "./Dialog";

/** A sheet over the current page: full screen on a phone, centred on larger screens. */
export function Modal({ label, wide = false, onClose, children }: { label: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const { s } = useStore();
  const box = useRef<HTMLDivElement>(null);
  useModal(box, onClose);
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);
  return (
    <div className="fixed inset-0 z-[60] flex justify-center bg-black/60 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={label}
        className={`flex h-full w-full flex-col bg-page shadow-lg sm:h-auto sm:max-h-full sm:rounded-2xl ${wide ? "sm:max-w-5xl" : "sm:max-w-2xl"}`}>
        <div className="flex justify-end border-b border-line px-3 py-2">
          <button type="button" onClick={onClose} aria-label={s.dialog.close} className="btn btn-outline">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">{children}</div>
      </div>
    </div>
  );
}
