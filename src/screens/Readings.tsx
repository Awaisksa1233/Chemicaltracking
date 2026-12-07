import { AlertTriangle, Check, CheckCircle2 } from "lucide-react";
import { useRef, useState } from "react";
import { PageHeader, Segmented, useSaveOnClose } from "../components/ui";
import { cmToLitres, litresToCm, MAX_TANK_L } from "../domain/calc";
import { closeDialog, go } from "../router";
import { useStore } from "../store";
import type { Shift, Tank } from "../types";

type Unit = "L" | "cm";
const UNIT_KEY = "rw-reading-unit";
/** The height calibration is for the 25 L jerrycan only. */
const takesCm = (tank: Tank) => tank.capacity === MAX_TANK_L;

/** The parent keys this by shift, so drafts reset when the shift changes. */
export function Readings({ shift }: { shift: Shift }) {
  const { data, dispatch, s, lang, name } = useStore();
  const saved = (tankId: string) =>
    data.readings.find((r) => r.tankId === tankId && r.date === data.today && r.shift === shift);
  // A saved reading opens in the unit it was entered in; new ones use the last unit chosen on this device.
  const [units, setUnits] = useState<Record<string, Unit>>(() => {
    const preferred: Unit = localStorage.getItem(UNIT_KEY) === "cm" ? "cm" : "L";
    return Object.fromEntries(data.tanks.map((t) => {
      const r = saved(t.id);
      return [t.id, !takesCm(t) ? "L" : r ? (r.cm === undefined ? "L" : "cm") : preferred];
    }));
  });
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.tanks.map((t) => {
      const r = saved(t.id);
      return [t.id, String((units[t.id] === "cm" ? r?.cm : r?.litres) ?? "")];
    })),
  );

  const isNumber = (raw: string) => raw.trim() !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0;
  const toLitres = (tankId: string, raw: string) => (units[tankId] === "cm" ? cmToLitres(Number(raw)) : Number(raw));
  const isSaved = (tankId: string, raw: string) => {
    const r = saved(tankId);
    return !!r && isNumber(raw) && (units[tankId] === "cm" ? Number(raw) === r.cm : Number(raw) === r.litres && r.cm === undefined);
  };
  const missing = data.tanks.filter((t) => !saved(t.id));
  const anySaved = missing.length < data.tanks.length;

  // Warnings compare with the level when the dialog opened, so they stay up after the value is saved.
  const [before] = useState(() => Object.fromEntries(data.tanks.map((t) => [t.id, t.currentLitres])));
  const typed = useRef(new Set<string>());
  const warning = (tank: Tank, raw: string) => {
    if (raw.trim() === "" || !typed.current.has(tank.id)) return "";
    if (!isNumber(raw)) return s.readings.invalid;
    const litres = toLitres(tank.id, raw);
    if (litres > tank.capacity) return s.readings.warnCap;
    if (litres > before[tank.id] + 0.5) return s.readings.warnRise;
    if (before[tank.id] - litres > tank.capacity * 0.25) return s.readings.warnJump;
    return "";
  };

  // Only fields typed in here are saved, so an untouched value never overwrites someone else's reading.
  const edited = useRef(new Set<string>());
  const save = (tanks: Tank[]) => {
    const ready = tanks.filter((t) => {
      const raw = drafts[t.id];
      return edited.current.has(t.id) && isNumber(raw) && toLitres(t.id, raw) <= t.capacity && !isSaved(t.id, raw);
    });
    if (!ready.length) return;
    ready.forEach((t) => edited.current.delete(t.id));
    dispatch({
      type: "saveReadings",
      shift,
      values: Object.fromEntries(ready.map((t) => [t.id, toLitres(t.id, drafts[t.id])])),
      cm: Object.fromEntries(ready.filter((t) => units[t.id] === "cm").map((t) => [t.id, Number(drafts[t.id])])),
    });
  };
  useSaveOnClose(() => save(data.tanks));

  // Switching converts the number already there, so it keeps meaning the same level.
  const setUnit = (tankId: string, unit: Unit) => {
    localStorage.setItem(UNIT_KEY, unit);
    if (unit === units[tankId]) return;
    const raw = drafts[tankId];
    const r = saved(tankId);
    if (isNumber(raw)) {
      const exact = isSaved(tankId, raw) ? (unit === "cm" ? r!.cm : r!.litres) : undefined;
      const converted = exact ?? (unit === "cm" ? litresToCm(Number(raw)) : cmToLitres(Number(raw)));
      setDrafts({ ...drafts, [tankId]: String(converted) });
    }
    setUnits({ ...units, [tankId]: unit });
  };

  return (
    <div className="space-y-4 text-lg">
      <PageHeader title={s.readings.title} subtitle={s.readings.subtitle}>
        <Segmented
          value={shift}
          onChange={(v) => go("readings", v)}
          options={[
            { value: "opening", label: s.readings.opening },
            { value: "closing", label: s.readings.closing },
          ]}
        />
      </PageHeader>

      {anySaved && (
        <div className={`card border-2 p-4 ${missing.length ? "border-warn bg-warnbg text-warn" : "border-ok bg-okbg text-ok"}`}>
          <div className="flex items-center gap-2 font-black">
            {missing.length ? <AlertTriangle className="h-6 w-6" aria-hidden="true" /> : <CheckCircle2 className="h-6 w-6" aria-hidden="true" />}
            <span className="num">{data.tanks.length - missing.length} / {data.tanks.length}</span>
          </div>
          <div className="text-base font-bold">
            {missing.length
              ? `${s.readings.missing} ${missing.map((t) => name(data.chemicals.find((c) => c.id === t.chemId)!)).join(lang === "ar" ? "، " : ", ")}`
              : s.readings.allDone}
          </div>
        </div>
      )}

      {data.tanks.map((tank) => {
        const chem = data.chemicals.find((c) => c.id === tank.chemId)!;
        const raw = drafts[tank.id];
        const warn = warning(tank, raw);
        const unit = units[tank.id];
        return (
          <div key={tank.id} className="card space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <label htmlFor={`r-${tank.id}`} className="text-xl font-extrabold">{name(chem)}</label>
                <div className="text-sm text-muted">
                  {s.readings.last}:{" "}
                  <span className="num font-bold">≈ {tank.currentLitres} / {tank.capacity} L</span>
                </div>
              </div>
              {takesCm(tank) && (
                <div role="group" aria-label={`${s.readings.unit}: ${name(chem)}`} className="w-32">
                  <Segmented value={unit} onChange={(v) => setUnit(tank.id, v)} options={[{ value: "L", label: "L" }, { value: "cm", label: "cm" }]} />
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              <input
                id={`r-${tank.id}`}
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={raw}
                onChange={(e) => { edited.current.add(tank.id); typed.current.add(tank.id); setDrafts({ ...drafts, [tank.id]: e.target.value }); }}
                onBlur={() => save([tank])}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                className="field num text-xl font-black"
              />
              <span className="w-14 shrink-0 rounded-xl bg-page py-3 text-center text-base font-bold text-muted">{unit}</span>
            </div>
            {unit === "cm" && (
              <div className="text-sm font-bold text-muted">
                {isNumber(raw) ? <span className="num">≈ {cmToLitres(Number(raw))} L</span> : s.readings.cmHint}
              </div>
            )}
            {isSaved(tank.id, raw) && (
              <div role="status" className="flex items-center gap-1.5 text-sm font-bold text-ok">
                <Check className="h-4 w-4" aria-hidden="true" />
                {s.dialog.saved}
              </div>
            )}
            {warn && (
              <div className="flex items-center gap-2 rounded-xl bg-warnbg p-3 text-sm font-bold text-warn">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                {warn}
              </div>
            )}
          </div>
        );
      })}

      <p className="text-center text-sm text-muted">{s.dialog.autoSave}</p>
      <button type="button" onClick={closeDialog} className="btn btn-primary btn-big">{s.dialog.done}</button>
    </div>
  );
}
