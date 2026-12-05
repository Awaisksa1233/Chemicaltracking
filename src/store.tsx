import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { fetchRemote, loadData, saveData, sendAction } from "./data/repository";
import { reducer, type Action } from "./domain/reducer";
import { STRINGS, type Strings } from "./i18n";
import type { Alert, Chemical, Data, Lang, Program, Role } from "./types";

interface Store {
  data: Data;
  dispatch: (action: Action) => void;
  lang: Lang;
  setLang: (lang: Lang) => void;
  dark: boolean;
  setDark: (dark: boolean) => void;
  role: Role;
  setRole: (role: Role) => void;
  /** True when changes are saved on the server, not just in this browser. */
  synced: boolean;
  s: Strings;
  name: (item: Chemical | Program) => string;
  toast: (message: string) => void;
}

const Context = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(Context);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}

function usePref<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => (localStorage.getItem(key) as T | null) ?? fallback);
  useEffect(() => localStorage.setItem(key, value), [key, value]);
  return [value, setValue];
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, localDispatch] = useReducer(reducer, undefined, loadData);
  // Server mode is on once the API has answered; until then (or without one) changes stay in this browser.
  const online = useRef(false);
  const [synced, setSynced] = useState(false);
  const pending = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [lang, setLang] = usePref<Lang>("rw-lang", "en");
  const [theme, setTheme] = usePref<"light" | "dark">("rw-theme", "light");
  const [role, setRole] = usePref<Role>("rw-role", "shift");
  const [message, setMessage] = useState<{ text: string; id: number } | null>(null);

  const fail = useRef<() => void>(() => {});
  fail.current = () => setMessage({ text: STRINGS[lang].syncFailed, id: Date.now() });

  useEffect(() => {
    let cancelled = false;
    fetchRemote().then((r) => {
      if (cancelled || !r.ok) return;
      online.current = true;
      setSynced(true);
      if (pending.current === 0) localDispatch({ type: "replace", data: r.data });
    });
    return () => { cancelled = true; };
  }, []);

  // Apply at once for a quick screen, then let the server confirm. Actions are sent
  // one at a time, in order; the server's copy replaces ours once nothing is waiting.
  const dispatch = useCallback((action: Action) => {
    localDispatch(action);
    if (!online.current) return;
    pending.current++;
    queue.current = queue.current.then(async () => {
      const r = await sendAction(action);
      pending.current--;
      if (r.ok) {
        if (pending.current === 0) localDispatch({ type: "replace", data: r.data });
      } else {
        fail.current();
        if (pending.current === 0) {
          const latest = await fetchRemote();
          if (latest.ok) localDispatch({ type: "replace", data: latest.data });
        }
      }
    });
  }, []);

  useEffect(() => {
    if (!saveData(data)) setMessage({ text: STRINGS[lang].photo.storageFull, id: Date.now() });
  }, [data]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === "ar" ? "rtl" : "ltr";
    root.classList.toggle("dark", theme === "dark");
  }, [lang, theme]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 3000);
    return () => clearTimeout(timer);
  }, [message]);

  const store: Store = {
    data,
    dispatch,
    lang,
    setLang,
    dark: theme === "dark",
    setDark: (d) => setTheme(d ? "dark" : "light"),
    role,
    setRole,
    synced,
    s: STRINGS[lang],
    name: (item) => (lang === "ar" ? item.nameAr : item.nameEn),
    toast: (text) => setMessage({ text, id: Date.now() }),
  };

  return (
    <Context.Provider value={store}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] sm:bottom-4 flex justify-center px-4">
        {message && (
          <div className="max-w-md rounded-xl bg-gray-900 px-4 py-3 text-sm font-bold text-white shadow-lg">
            {message.text}
          </div>
        )}
      </div>
    </Context.Provider>
  );
}

export function alertText(alert: Alert, s: Strings): string {
  const shift = alert.shift ? s.readings[alert.shift] : "";
  return s.alertText[alert.type].replace("{v}", String(alert.value ?? "")).replace("{shift}", shift);
}
