import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { api, clearCache, fetchRemote, loadData, saveData, sendAction, type Account } from "./data/repository";
import { reducer, type Action } from "./domain/reducer";
import { STRINGS, type Strings } from "./i18n";
import type { Alert, Chemical, Data, Lang, Program, Role } from "./types";
import { ROLES } from "./domain/permissions";

/**
 * checking: asking the server; local: no server, demo mode (dev only); offline: the deployed server
 * could not be reached; anon: sign-in needed; user: signed in.
 */
export type AuthState = "checking" | "local" | "offline" | "anon" | "user";

/** Sent by the ops screens when the server says the session has ended. */
export const SESSION_ENDED = "rw-session-ended";
export type LoginError = "wrong" | "locked" | "unavailable";

interface Store {
  data: Data;
  auth: AuthState;
  /** In server mode, false until the server's data has arrived. */
  ready: boolean;
  user: Account | null;
  login: (username: string, password: string) => Promise<LoginError | null>;
  /** Ask the server again after it could not be reached at startup. */
  retry: () => void;
  logout: () => Promise<void>;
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
  const [auth, setAuth] = useState<AuthState>("checking");
  const [user, setUser] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);
  const online = useRef(false);
  const pending = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [lang, setLang] = usePref<Lang>("rw-lang", "en");
  const [theme, setTheme] = usePref<"light" | "dark">("rw-theme", "light");
  const [storedRole, setRole] = usePref<Role>("rw-role", "team_leader");
  const localRole: Role = ROLES.includes(storedRole) ? storedRole : "team_leader"; // an old "shift"/"manager" value falls back
  const [message, setMessage] = useState<{ text: string; id: number } | null>(null);
  const role: Role = user ? user.role : localRole;

  const fail = useRef<() => void>(() => {});
  fail.current = () => setMessage({ text: STRINGS[lang].syncFailed, id: Date.now() });

  const signedOut = useCallback(() => {
    online.current = false;
    setRole("team_leader"); // forget any elevated local role once the session is over
    setUser(null);
    setReady(false);
    setAuth("anon");
  }, [setRole]);

  /** Load the server's data for a signed-in person. */
  const enter = useCallback(async (account: Account): Promise<boolean> => {
    const r = await fetchRemote();
    if (!r.ok) return false;
    clearCache();
    localDispatch({ type: "replace", data: r.data });
    online.current = true;
    setUser(account);
    setReady(true);
    setAuth("user");
    return true;
  }, []);

  // Demo mode only where there is no API by design (the Vite dev server). A deployed app that
  // cannot reach its server says so instead of quietly working on browser-only mock data.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setAuth("checking");
    api<{ user: Account }>("/api/me").then(async (r) => {
      if (cancelled) return;
      if (r.kind === "none") return setAuth(import.meta.env.DEV ? "local" : "offline");
      if (r.ok && (await enter(r.body.user))) return;
      if (!cancelled) setAuth(!r.ok && r.status === 401 ? "anon" : "offline");
    });
    return () => { cancelled = true; };
  }, [enter, attempt]);

  useEffect(() => {
    window.addEventListener(SESSION_ENDED, signedOut);
    return () => window.removeEventListener(SESSION_ENDED, signedOut);
  }, [signedOut]);

  const login = useCallback(async (username: string, password: string): Promise<LoginError | null> => {
    const r = await api<{ user: Account }>("/api/login", "POST", { username, password });
    if (r.kind === "none") return "unavailable";
    if (!r.ok) return r.status === 429 ? "locked" : r.status === 401 ? "wrong" : "unavailable";
    return (await enter(r.body.user)) ? null : "unavailable";
  }, [enter]);

  const logout = useCallback(async () => {
    await api("/api/logout", "POST", {});
    signedOut();
  }, [signedOut]);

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
      } else if (r.status === 401) {
        signedOut();
      } else {
        fail.current();
        if (pending.current === 0) {
          const latest = await fetchRemote();
          if (latest.ok) localDispatch({ type: "replace", data: latest.data });
        }
      }
    });
  }, [signedOut]);

  useEffect(() => {
    if (auth === "local" && !saveData(data)) setMessage({ text: STRINGS[lang].photo.storageFull, id: Date.now() });
  }, [data, auth]);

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
    auth,
    ready,
    user,
    login,
    retry: () => setAttempt((n) => n + 1),
    logout,
    role,
    setRole,
    synced: auth === "user",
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
