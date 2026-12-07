import { useSyncExternalStore } from "react";

export const SCREENS = [
  "home", "tanks", "readings", "refill", "cars", "detail", "dashboard", "setup", "alerts", "tasks", "checklists", "inspections", "issues", "supplies",
] as const;
export type Screen = (typeof SCREENS)[number];

export function go(screen: Screen, param?: string) {
  window.location.hash = param ? `/${screen}/${param}` : `/${screen}`;
  window.scrollTo({ top: 0 });
}

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

export function useRoute(): { screen: Screen | null; param?: string } {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [, screen, param] = hash.split("/");
  return { screen: SCREENS.find((s) => s === screen) ?? null, param };
}
