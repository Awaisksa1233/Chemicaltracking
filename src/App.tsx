import {
  Bell, Car, Droplet, Home as HomeIcon, Languages, LayoutDashboard, LineChart, Menu, Moon, Ruler,
  ClipboardCheck, ListTodo, Package, Wrench, LogOut, SlidersHorizontal, Sun, type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { go, useRoute, type Screen } from "./router";
import { Alerts } from "./screens/Alerts";
import { CarCount } from "./screens/CarCount";
import { Checklists } from "./screens/Checklists";
import { Dashboard } from "./screens/Dashboard";
import { Detail } from "./screens/Detail";
import { Home } from "./screens/Home";
import { Issues } from "./screens/Issues";
import { Login } from "./screens/Login";
import { Readings } from "./screens/Readings";
import { Refill } from "./screens/Refill";
import { Supplies } from "./screens/Supplies";
import { Setup } from "./screens/Setup";
import { Tasks } from "./screens/Tasks";
import { useStore } from "./store";
import type { Role } from "./types";

const ICONS: Record<Screen, LucideIcon> = {
  home: HomeIcon, readings: Ruler, refill: Droplet, cars: Car, detail: LineChart,
  dashboard: LayoutDashboard, setup: SlidersHorizontal, alerts: Bell, tasks: ListTodo, checklists: ClipboardCheck, issues: Wrench, supplies: Package,
};

// Which screens each role sees. With a server, the role comes from the signed-in account and the
// server enforces it (src/domain/permissions.ts); without one, the demo switch picks it.
const NAV: Record<Role, Screen[]> = {
  shift: ["home", "tasks", "checklists", "issues", "supplies", "readings", "refill", "cars", "detail", "alerts"],
  manager: ["dashboard", "home", "tasks", "checklists", "issues", "supplies", "readings", "refill", "cars", "detail", "alerts", "setup"],
};

/** Tabs on the phone's bottom bar; the rest sit under "More". */
const BOTTOM: Record<Role, Screen[]> = {
  shift: ["home", "tasks", "checklists", "refill"],
  manager: ["dashboard", "tasks", "issues", "alerts"],
};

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
  const { data, s, lang, setLang, dark, setDark, role, setRole, synced, user, logout } = useStore();
  const route = useRoute();
  const landing: Screen = role === "manager" ? "dashboard" : "home";
  const screen = route.screen && NAV[role].includes(route.screen) ? route.screen : landing;
  const openCount = data.alerts.filter((a) => a.status === "open").length;
  const date = new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn-ca-gregory" : "en-GB", {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(data.today + "T12:00:00Z"));

  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [screen]);

  useEffect(() => {
    if (route.screen !== screen) go(screen);
  }, [route.screen, screen]);

  const switchRole = (next: Role) => {
    setRole(next);
    go(next === "manager" ? "dashboard" : "home");
  };

  // Signed in: show who it is. No server: the demo switch between the two roles.
  const roleSwitch = user ? (
    <div className="flex items-center gap-2">
      <span className="min-w-0 truncate text-sm"><span className="font-bold">{user.name}</span> <span className="text-muted">· {role === "manager" ? s.manager : s.shiftLead}</span></span>
      <button type="button" onClick={() => void logout()} className="btn btn-outline whitespace-nowrap">
        <LogOut className="h-4 w-4" />
        {s.login.signOut}
      </button>
    </div>
  ) : (
    <div className="flex gap-1 rounded-xl border border-line bg-page p-1">
      {(["shift", "manager"] as Role[]).map((r) => (
        <button key={r} type="button" aria-pressed={role === r} onClick={() => switchRole(r)} className={`btn flex-1 whitespace-nowrap ${role === r ? "btn-primary" : ""}`}>
          {r === "shift" ? s.shiftLead : s.manager}
        </button>
      ))}
    </div>
  );
  const inMore = NAV[role].filter((id) => !BOTTOM[role].includes(id));

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:flex-wrap sm:px-6 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-crimson text-lg font-black text-white">RW</div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-extrabold sm:text-lg">{s.brand}</span>
                <span className="hidden rounded-full bg-body px-2 py-0.5 text-xs font-bold text-surface sm:inline">{s.site}</span>
              </div>
              <div className="truncate text-xs text-muted">
                <span className="hidden sm:inline">{s.siteName} • </span>
                {date}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden sm:block">{roleSwitch}</div>
            <button type="button" onClick={() => setLang(lang === "en" ? "ar" : "en")} className="btn btn-outline">
              <Languages className="h-4 w-4" />
              {s.otherLang}
            </button>
            <button type="button" onClick={() => setDark(!dark)} aria-label={s.toggleTheme} className="btn btn-outline px-0">
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <nav className="hidden overflow-x-auto border-t border-line [scrollbar-width:none] sm:block">
          <div className="mx-auto flex max-w-6xl gap-1.5 px-3 py-2 sm:px-6">
            {NAV[role].map((id) => {
              const Icon = ICONS[id];
              return (
                <button key={id} type="button" aria-current={screen === id ? "page" : undefined} onClick={() => go(id)}
                  className={`btn shrink-0 ${screen === id ? "btn-primary" : "text-muted"}`}>
                  <Icon className="h-4 w-4" />
                  {s.nav[id]}
                  {id === "alerts" && <span className="num">({openCount})</span>}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl px-3 py-4 pb-28 sm:px-6 sm:py-5 sm:pb-24">
        {screen === "home" && <Home />}
        {screen === "readings" && (
          <Readings key={route.param ?? "opening"} shift={route.param === "closing" ? "closing" : "opening"} />
        )}
        {screen === "refill" && <Refill tankId={route.param} />}
        {screen === "cars" && <CarCount />}
        {screen === "detail" && <Detail tankId={route.param} />}
        {screen === "dashboard" && <Dashboard />}
        {screen === "setup" && <Setup />}
        {screen === "alerts" && <Alerts />}
        {screen === "tasks" && <Tasks />}
        {screen === "checklists" && <Checklists />}
        {screen === "issues" && <Issues />}
        {screen === "supplies" && <Supplies />}
        {!synced && <p className="mt-8 text-center text-xs text-muted">{s.mockNote}</p>}
      </main>

      {/* Phone navigation */}
      {more && <button type="button" aria-label={s.close} onClick={() => setMore(false)} className="fixed inset-0 z-40 bg-black/40 sm:hidden" />}
      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden">
        {more && (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto border-b border-line p-3">
            {inMore.map((id) => {
              const Icon = ICONS[id];
              return (
                <button key={id} type="button" onClick={() => { setMore(false); go(id); }}
                  className={`btn w-full justify-start ${screen === id ? "btn-primary" : "bg-page"}`}>
                  <Icon className="h-5 w-5" />
                  {s.nav[id]}
                  {id === "alerts" && <span className="num">({openCount})</span>}
                </button>
              );
            })}
            {roleSwitch}
          </div>
        )}
        <nav className="grid grid-cols-5">
          {BOTTOM[role].map((id) => {
            const Icon = ICONS[id];
            return (
              <button key={id} type="button" aria-current={screen === id ? "page" : undefined} onClick={() => { setMore(false); go(id); }}
                className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-bold ${screen === id && !more ? "text-crimson" : "text-muted"}`}>
                <Icon className="h-5 w-5" />
                <span className="max-w-full truncate">{s.navShort[id]}</span>
                {id === "alerts" && openCount > 0 && (
                  <span className="num absolute end-3 top-1 rounded-full bg-crimson px-1.5 text-[10px] text-white">{openCount}</span>
                )}
              </button>
            );
          })}
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)}
            className={`flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-bold ${more || inMore.includes(screen) ? "text-crimson" : "text-muted"}`}>
            <Menu className="h-5 w-5" />
            <span>{s.more}</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
