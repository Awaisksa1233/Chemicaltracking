import { Eye, EyeOff } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useStore } from "../store";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Open modals, newest last: only that one reacts to Tab and Escape. */
const stack: object[] = [];

/**
 * Makes a container behave like a modal dialog: Tab stays inside it, Escape closes it,
 * and focus returns to whatever opened it when it unmounts.
 */
export function useModal(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const box = ref.current;
    if (box && !box.contains(document.activeElement)) box.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const token = {};
    stack.push(token);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== token) return;
      if (e.key === "Escape") { e.stopPropagation(); close.current(); return; }
      if (e.key !== "Tab" || !box) return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      stack.splice(stack.indexOf(token), 1);
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, [ref]);
}

type Ask =
  | { kind: "confirm"; message: string; resolve: (ok: boolean) => void }
  | { kind: "password"; message: string; hint: string; resolve: (value: string | null) => void };

type Ctx = {
  confirm: (message: string) => Promise<boolean>;
  askPassword: (message: string, hint: string) => Promise<string | null>;
};
const DialogContext = createContext<Ctx | null>(null);

/** Replaces window.confirm / window.prompt with in-app dialogs that follow theme, language and direction. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask>();
  const confirm = useCallback((message: string) => new Promise<boolean>((resolve) => setAsk({ kind: "confirm", message, resolve })), []);
  const askPassword = useCallback(
    (message: string, hint: string) => new Promise<string | null>((resolve) => setAsk({ kind: "password", message, hint, resolve })),
    [],
  );
  return (
    <DialogContext.Provider value={{ confirm, askPassword }}>
      {children}
      {ask && <AskDialog ask={ask} done={() => setAsk(undefined)} />}
    </DialogContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error("DialogProvider is missing");
  return ctx;
}

function AskDialog({ ask, done }: { ask: Ask; done: () => void }) {
  const { s } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);
  const answer = (ok: boolean) => {
    if (ask.kind === "confirm") ask.resolve(ok);
    else ask.resolve(ok ? value : null);
    done();
  };
  useModal(box, () => answer(false));
  const needsValue = ask.kind === "password";
  const valid = !needsValue || value.length >= 8;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4">
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="ask-msg" className="card w-full max-w-sm space-y-4 p-5 shadow-lg">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) answer(true); }}>
          <p id="ask-msg" className="font-bold">{ask.message}</p>
          {ask.kind === "password" && (
            <div>
              <label className="label" htmlFor="ask-pass">{ask.hint}</label>
              <div className="flex gap-2">
                <input id="ask-pass" type={shown ? "text" : "password"} autoComplete="new-password" value={value}
                  onChange={(e) => setValue(e.target.value)} className="field min-w-0 flex-1" />
                <button type="button" aria-pressed={shown} aria-label={shown ? s.dialog.hide : s.dialog.show}
                  onClick={() => setShown(!shown)} className="btn btn-outline">
                  {shown ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => answer(false)} className="btn btn-outline flex-1">{s.dialog.cancel}</button>
            <button type="submit" disabled={!valid} className="btn btn-primary flex-1">{s.dialog.ok}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
