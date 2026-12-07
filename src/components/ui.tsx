import { AlertCircle, AlertTriangle, Check, CheckCircle2, OctagonAlert, TrendingDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { kBand, type TankStatus } from "../domain/calc";
import { useStore } from "../store";
import type { Severity } from "../types";

const TONES = {
  ok: "bg-okbg text-ok",
  warn: "bg-warnbg text-warn",
  crit: "bg-critbg text-crit",
  info: "bg-infobg text-info",
};

export function Pill({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: TankStatus }) {
  const { s } = useStore();
  const [tone, Icon] = (
    { ok: ["ok", CheckCircle2], low: ["warn", AlertTriangle], critical: ["crit", OctagonAlert] } as const
  )[status];
  return (
    <Pill tone={tone}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {s.status[status]}
    </Pill>
  );
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { s } = useStore();
  const [tone, Icon] = (
    { high: ["crit", OctagonAlert], medium: ["warn", AlertTriangle], low: ["info", TrendingDown] } as const
  )[severity];
  return (
    <Pill tone={tone}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {s.severity[severity]}
    </Pill>
  );
}

export function KBadge({ k }: { k: number | null }) {
  const { s } = useStore();
  if (k === null) return <span className="text-muted">—</span>;
  const [tone, Icon] = ({ good: ["ok", Check], warn: ["warn", AlertTriangle], bad: ["crit", AlertCircle] } as const)[
    kBand(k)
  ];
  return (
    <Pill tone={tone}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      <span className="num" title={s.refill.k}>{k.toFixed(2)}</span>
    </Pill>
  );
}

export function PageHeader({ title, subtitle, children, as: Heading = "h1" }: { title: string; subtitle: string; children?: ReactNode; as?: "h1" | "h2" }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <Heading className="text-2xl font-black">{title}</Heading>
        <p className="text-muted">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

export function Segmented<T extends string>({
  value, options, onChange,
}: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex w-full flex-wrap gap-1 rounded-xl sm:inline-flex sm:w-auto border border-line bg-surface p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`btn flex-1 whitespace-nowrap px-2 sm:px-4 ${value === o.value ? "btn-primary" : ""}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl bg-page p-3 ${className}`}>
      <div className="text-xs font-bold text-muted">{label}</div>
      <div className="num mt-1 text-2xl font-black">{children}</div>
    </div>
  );
}

/** Runs the latest `save` when the component goes away, e.g. a dialog closed with Escape before the field lost focus. */
export function useSaveOnClose(save: () => void) {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => latest.current(), []);
}

/** Number input that commits on blur or Enter; a value outside min..max is reverted with a visible message. */
export function NumberSetting({
  value, onCommit, min = 0, max = Infinity, step = 1, label,
}: { value: number; onCommit: (v: number) => void; min?: number; max?: number; step?: number; label: string }) {
  const { s } = useStore();
  const [draft, setDraft] = useState(String(value));
  const [invalid, setInvalid] = useState(false);
  const edited = useRef(false);
  useEffect(() => { setDraft(String(value)); setInvalid(false); }, [value]);
  const fits = (n: number) => draft.trim() !== "" && Number.isFinite(n) && n >= min && n <= max;
  const commit = () => {
    const n = Number(draft);
    edited.current = false;
    if (!fits(n)) { setDraft(String(value)); setInvalid(true); }
    else { setInvalid(false); if (n !== value) onCommit(n); }
  };
  useSaveOnClose(() => { if (edited.current && fits(Number(draft)) && Number(draft) !== value) onCommit(Number(draft)); });
  const range = s.setup.outOfRange.replace("{min}", String(min)).replace("{max}", Number.isFinite(max) ? String(max) : "∞");
  return (
    <div>
      <input
        type="number"
        aria-label={label}
        min={min}
        max={Number.isFinite(max) ? max : undefined}
        step={step}
        value={draft}
        onChange={(e) => { edited.current = true; setDraft(e.target.value); setInvalid(false); }}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        aria-invalid={invalid || undefined}
        className="field num w-24"
      />
      {invalid && <p role="alert" className="mt-1 text-xs font-bold text-crit">{range}</p>}
    </div>
  );
}
