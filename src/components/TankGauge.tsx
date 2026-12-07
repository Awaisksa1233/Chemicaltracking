import { useId } from "react";
import { litresToCm, MAX_TANK_L } from "../domain/calc";
import type { TankStatus } from "../domain/calc";
import { useStore } from "../store";

/** Top and bottom of the liquid, its surface highlight (left, middle, right) and the surface edge. */
const LIQUID: Record<TankStatus, { body: [string, string]; surface: [string, string, string]; edge: string }> = {
  ok: { body: ["#22c55e", "#166534"], surface: ["#4ade80", "#86efac", "#22c55e"], edge: "#bbf7d0" },
  low: { body: ["#f59e0b", "#b45309"], surface: ["#fbbf24", "#fcd34d", "#f59e0b"], edge: "#fde68a" },
  critical: { body: ["#ef4444", "#991b1b"], surface: ["#f87171", "#fca5a5", "#ef4444"], edge: "#fecaca" },
};

/** The floor of the drawing, and the height from it to the full mark. */
const FLOOR = 300;
const FULL_HEIGHT = 236;
const REFILL_L = 5;
const BODY = { x: 115, y: 42, width: 130, height: 258, rx: 22 };
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/**
 * The 25 L jerrycan, filled to the height the liquid would stand at, with cm on one side and litres
 * on the other. Other sizes have no calibration and get unlabelled quarter marks.
 * Decorative: the numbers below it say the level.
 */
export function TankGauge({ litres, capacity, status }: { litres: number; capacity: number; status: TankStatus }) {
  const { s, lang } = useStore();
  const id = useId();
  const colors = LIQUID[status];
  const calibrated = capacity === MAX_TANK_L;
  const height = (l: number) => (calibrated ? litresToCm(l) / litresToCm(capacity) : l / capacity);
  const yAt = (l: number) => Math.round((FLOOR - Math.max(0, Math.min(1, height(l))) * FULL_HEIGHT) * 10) / 10;
  const level = capacity > 0 ? yAt(litres) : FLOOR;
  const wave = `M 110 ${level} Q 145 ${level - 4}, 180 ${level} T 250 ${level}`;

  return (
    <svg viewBox="14 16 332 306" direction="ltr" aria-hidden="true" className="w-full max-w-[19rem]">
      <defs>
        <linearGradient id={`${id}shell`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e2e8f0" stopOpacity="0.7" />
          <stop offset="0.2" stopColor="#f8fafc" stopOpacity="0.35" />
          <stop offset="0.8" stopColor="#f1f5f9" stopOpacity="0.3" />
          <stop offset="1" stopColor="#cbd5e1" stopOpacity="0.75" />
        </linearGradient>
        <linearGradient id={`${id}body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={colors.body[0]} />
          <stop offset="1" stopColor={colors.body[1]} />
        </linearGradient>
        <linearGradient id={`${id}surface`} x1="0" y1="0" x2="1" y2="0">
          {colors.surface.map((c, i) => <stop key={i} offset={i / 2} stopColor={c} />)}
        </linearGradient>
        <clipPath id={`${id}clip`}><rect {...BODY} /></clipPath>
      </defs>

      {/* Cap */}
      <path d="M 156 42 L 156 30 C 156 25 160 22 165 22 L 195 22 C 200 22 204 25 204 30 L 204 42" className="fill-line stroke-muted" strokeWidth="2.5" />
      <rect x="163" y="27" width="34" height="8" rx="3" className="fill-surface stroke-muted" strokeWidth="1.5" />

      <rect {...BODY} fill={`url(#${id}shell)`} className="dark:opacity-20" />

      {level < FLOOR && (
        <g clipPath={`url(#${id}clip)`}>
          <rect x="110" y={level} width="140" height={FLOOR - level} fill={`url(#${id}body)`} />
          <path d={`${wave} L 250 ${level + 6} L 110 ${level + 6} Z`} fill={`url(#${id}surface)`} opacity="0.9" />
          <path d={wave} fill="none" stroke={colors.edge} strokeWidth="1.5" />
        </g>
      )}

      {/* Shine, then the outline on top */}
      <rect x="125" y="54" width="10" height="234" rx="5" fill="#fff" className="opacity-45 dark:opacity-10" />
      <rect x="228" y="62" width="4" height="218" rx="2" fill="#fff" className="opacity-25 dark:opacity-5" />
      <rect {...BODY} fill="none" className="stroke-muted" strokeWidth="2.5" />

      {calibrated
        ? [25, 20, 15, 10, REFILL_L].map((mark) => {
          const y = yAt(mark);
          const refill = mark === REFILL_L;
          const tick = { stroke: refill ? "#dc2626" : "#94a3b8", strokeWidth: 1.5, strokeLinecap: "round" } as const;
          const text = { y: y + 4, fontSize: 13, fontWeight: refill ? 800 : 700, fill: refill ? "#dc2626" : undefined, className: refill ? undefined : "fill-muted" };
          return (
            <g key={mark}>
              <line x1="103" y1={y} x2="115" y2={y} {...tick} />
              <line x1="118" y1={y} x2="242" y2={y} stroke={refill ? "#fecaca" : "#94a3b8"} strokeOpacity={refill ? 1 : 0.5} strokeWidth="1" strokeDasharray={refill ? "4 3" : "2 3"} />
              <line x1="245" y1={y} x2="257" y2={y} {...tick} />
              <text x="97" textAnchor="end" fontFamily={MONO} {...text}>{litresToCm(mark)} cm</text>
              <text x="263" textAnchor="start" {...text}>{mark} L{refill && ` (${s.detail.refillMark})`}</text>
            </g>
          );
        })
        : [0.25, 0.5, 0.75].map((part) => (
          <line key={part} x1="233" y1={yAt(part * capacity)} x2="245" y2={yAt(part * capacity)} stroke="#94a3b8" strokeWidth="1.5" />
        ))}

      <line x1="95" y1={FLOOR} x2="265" y2={FLOOR} stroke="#94a3b8" strokeWidth="1.5" />
      {calibrated && (
        <text x="180" y="316" textAnchor="middle" fontSize="11" fontWeight="600" fill="#94a3b8" letterSpacing={lang === "en" ? "0.08em" : undefined}>
          {s.home.floor}
        </text>
      )}
    </svg>
  );
}
