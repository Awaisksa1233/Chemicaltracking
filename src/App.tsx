import {
  Beaker, Home as HomeIcon, Languages, LogOut, Moon, ClipboardCheck, ClipboardList, ListTodo, Package, Wrench, Sun, type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { go, useRoute, type Screen } from "./router";
import { Alerts } from "./screens/Alerts";
import { CarCount } from "./screens/CarCount";
import { Checklists } from "./screens/Checklists";
import { Dashboard } from "./screens/Dashboard";
import { Detail } from "./screens/Detail";
import { Home } from "./screens/Home";
import { Inspections } from "./screens/Inspections";
import { Tanks } from "./screens/Tanks";
import { Issues } from "./screens/Issues";
import { Login } from "./screens/Login";
import { Readings } from "./screens/Readings";
import { Refill } from "./screens/Refill";
import { Supplies } from "./screens/Supplies";
import { Setup } from "./screens/Setup";
import { Tasks } from "./screens/Tasks";
import { useStore } from "./store";
import type { Role } from "./types";
import { isFull } from "./domain/permissions";

/** The one navigation: six everyday items plus "Chem", which groups the tank screens. */
type Tab = "home" | "tasks" | "checklists" | "inspections" | "issues" | "supplies" | "chem";
const TABS: Tab[] = ["home", "tasks", "checklists", "inspections", "issues", "supplies", "chem"];
const TAB_ICONS: Record<Tab, LucideIcon> = {
  home: HomeIcon, tasks: ListTodo, checklists: ClipboardCheck, inspections: ClipboardList, issues: Wrench, supplies: Package, chem: Beaker,
};

// Screens that live under "Chem", shown as sub-tabs. With a server, the role comes from the signed-in
// account and the server enforces it (src/domain/permissions.ts); without one, the demo switch picks it.
const BASE_SCREENS: Screen[] = ["tanks", "readings", "refill", "cars", "detail", "alerts"];
const FULL_SCREENS: Screen[] = [...BASE_SCREENS, "setup"];
const CHEM: Record<Role, Screen[]> = {
  owner: FULL_SCREENS, business_manager: FULL_SCREENS, operations_manager: FULL_SCREENS,
  supervisor: BASE_SCREENS, team_leader: BASE_SCREENS,
  crew: ["tanks", "readings", "cars", "detail", "alerts"],
};

const tabOf = (screen: Screen): Tab =>
  screen === "dashboard" ? "home"
    : (TABS as string[]).includes(screen) ? (screen as Tab)
    : "chem";

export function App() {
  const { auth, ready, s, retry } = useStore();
  if (auth === "anon") return <Login />;
  if (auth === "offline") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert" className="font-bold text-crit">{s.login.unavailable}</p>
        <button type="button" onClick={retry} className="btn btn-primary">{s.login.retry}</button>
      </div>
    );
  }
  if (auth === "checking" || (auth === "user" && !ready)) {
    return <div className="flex min-h-screen items-center justify-center text-muted">{s.login.checking}</div>;
  }
  return <Shell />;
}

function Shell() {
  const { data, role, setRole, lang, setLang, dark, setDark, s, user, logout, synced } = useStore();
  const route = useRoute();
  const allowed: Screen[] = ["home", "dashboard", "tasks", "checklists", "inspections", "issues", "supplies", ...CHEM[role]];
  const screen: Screen = route.screen && allowed.includes(route.screen) ? route.screen : "home";
  const tab = tabOf(screen);
  const openCount = data.alerts.filter((a) => a.status === "open").length;
  const date = new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn-ca-gregory" : "en-GB", {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(data.today + "T12:00:00Z"));

  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLButtonElement>(null);
  useEffect(() => setMenu(false), [screen]);
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLElement>("div button:not([aria-haspopup])")?.focus();
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenu(false); avatarRef.current?.focus(); } };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [menu]);

  useEffect(() => {
    if (route.screen !== screen) go(screen);
  }, [route.screen, screen]);

  const short = (t: Tab) => (t === "chem" ? s.chemShort : s.navShort[t]);
  const openTab = (t: Tab) => go(t === "chem" ? CHEM[role][0] : t);

  const who = user?.name ?? s.roles[role];
  const initials = who.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "RW";

  return (
    <div className="min-h-screen sm:ps-20">
      {/* Sidebar (tablet and desktop) */}
      <aside className="fixed inset-y-0 start-0 z-50 hidden w-20 flex-col items-center gap-1 overflow-y-auto border-e border-line bg-surface py-3 sm:flex">
        <img src="/logo.svg" alt={s.brand} className="mb-3 w-14 shrink-0" />
        <nav aria-label={s.navLabel} className="flex w-full flex-col gap-1 px-1.5">
          {TABS.map((t) => {
            const Icon = TAB_ICONS[t];
            return (
              <button key={t} type="button" aria-current={tab === t ? "page" : undefined} onClick={() => openTab(t)}
                className={`relative flex flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-[11px] font-bold ${tab === t ? "bg-crimson text-white" : "text-muted hover:bg-page"}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="max-w-full truncate">{short(t)}</span>
                {t === "chem" && openCount > 0 && (
                  <span className="num absolute end-1 top-1 rounded-full bg-crimson px-1.5 text-[10px] text-white ring-2 ring-surface">{openCount}</span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/logo.svg" alt="" className="h-10 w-auto shrink-0 sm:hidden" />
            <div className="min-w-0">
              <div className="truncate font-extrabold sm:text-lg">{s.brand}</div>
              <div className="truncate text-xs text-muted">{s.siteName}</div>
            </div>
          </div>

          <div ref={menuRef} className="relative shrink-0">
            <button ref={avatarRef} type="button" aria-label={s.account} aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu(!menu)}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-page text-sm font-extrabold">
              {initials}
            </button>
            {menu && (
              <div className="absolute end-0 top-14 z-50 w-64 space-y-2 rounded-2xl border border-line bg-surface p-3 shadow-lg">
                <div className="px-1">
                  <div className="truncate font-bold">{who}</div>
                  <div className="text-xs text-muted">{s.roles[role]} · {date}</div>
                </div>
                {!user && (
                  <div className="flex gap-1 rounded-xl border border-line bg-page p-1">
                    {(["team_leader", "operations_manager"] as Role[]).map((r) => (
                      <button key={r} type="button" aria-pressed={role === r} onClick={() => { setRole(r); go("home"); }}
                        className={`btn flex-1 whitespace-nowrap ${role === r ? "btn-primary" : ""}`}>
                        {s.roles[r]}
                      </button>
                    ))}
                  </div>
                )}
                <button type="button" onClick={() => setLang(lang === "en" ? "ar" : "en")} className="btn btn-outline w-full justify-start">
                  <Languages className="h-4 w-4" aria-hidden="true" />
                  {s.otherLang}
                </button>
                <button type="button" onClick={() => setDark(!dark)} className="btn btn-outline w-full justify-start">
                  {dark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
                  {s.toggleTheme}
                </button>
                {user && (
                  <button type="button" onClick={() => void logout()} className="btn btn-outline w-full justify-start">
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    {s.login.signOut}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {tab === "chem" && (
          <div className="overflow-x-auto border-t border-line [scrollbar-width:none]">
            <div className="mx-auto flex max-w-6xl gap-1.5 px-3 py-2 sm:px-6">
              {CHEM[role].map((id) => (
                <button key={id} type="button" aria-current={screen === id ? "page" : undefined} onClick={() => go(id)}
                  className={`btn shrink-0 ${screen === id ? "btn-primary" : "text-muted"}`}>
                  {s.nav[id]}
                  {id === "alerts" && <span className="num">({openCount})</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl px-3 py-4 pb-28 sm:px-6 sm:py-5 sm:pb-24">
        {(screen === "home" || screen === "dashboard") && (
          <>
            <Home />
            {isFull(role) && <div className="mt-8"><Dashboard /></div>}
          </>
        )}
        {screen === "tanks" && <Tanks />}
        {screen === "readings" && (
          <Readings key={route.param ?? "opening"} shift={route.param === "closing" ? "closing" : "opening"} />
        )}
        {screen === "refill" && <Refill tankId={route.param} />}
        {screen === "cars" && <CarCount />}
        {screen === "detail" && <Detail tankId={route.param} />}
        {screen === "setup" && <Setup />}
        {screen === "alerts" && <Alerts />}
        {screen === "tasks" && <Tasks />}
        {screen === "checklists" && <Checklists />}
        {screen === "inspections" && <Inspections id={route.param} />}
        {screen === "issues" && <Issues />}
        {screen === "supplies" && <Supplies />}
        {!synced && <p className="mt-8 text-center text-xs text-muted">{s.mockNote}</p>}
      </main>

      {/* Phone navigation: the same items as the top row */}
      <nav aria-label={s.navLabelMobile} className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-[repeat(7,minmax(0,auto))] border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden">
        {TABS.map((t) => {
          const Icon = TAB_ICONS[t];
          return (
            <button key={t} type="button" aria-current={tab === t ? "page" : undefined} onClick={() => openTab(t)}
              className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-0.5 text-[11px] font-bold ${tab === t ? "text-crimson" : "text-muted"}`}>
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="max-w-full truncate">{short(t)}</span>
              {t === "chem" && openCount > 0 && (
                <span className="num absolute end-1 top-1 rounded-full bg-crimson px-1.5 text-[10px] text-white">{openCount}</span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
