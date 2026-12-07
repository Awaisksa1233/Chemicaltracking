import { useSyncExternalStore } from "react";

export const SCREENS = [
  "home", "tanks", "readings", "refill", "cars", "detail", "dashboard", "setup", "alerts", "tasks", "checklists", "inspections", "issues", "supplies",
] as const;
export type Screen = (typeof SCREENS)[number];

/** The Chem page and the dialogs that open over it. */
const CHEM_SCREENS: string[] = ["tanks", "readings", "refill", "cars", "detail", "alerts", "setup"];

export function go(screen: Screen, param?: string) {
  // Opening a dialog over the Chem page keeps the page where it was.
  const stays = CHEM_SCREENS.includes(screen) && CHEM_SCREENS.includes(window.location.hash.split("/")[1]);
  window.location.hash = param ? `/${screen}/${param}` : `/${screen}`;
  if (!stays) window.scrollTo({ top: 0 });
}

/** Back to the Chem page without leaving the dialog in the history. */
export const closeDialog = () => window.location.replace("#/tanks");

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

export function useRoute(): { screen: Screen | null; param?: string } {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [, screen, param] = hash.split("/");
  return { screen: SCREENS.find((s) => s === screen) ?? null, param };
}
