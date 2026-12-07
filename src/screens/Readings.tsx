import { AlertTriangle, Check, CheckCircle2 } from "lucide-react";
import { useRef, useState } from "react";
import { PageHeader, Segmented, useSaveOnClose } from "../components/ui";
import { closeDialog, go } from "../router";
import { useStore } from "../store";
import type { Shift, Tank } from "../types";

/** The parent keys this by shift, so drafts reset when the shift changes. */
export function Readings({ shift }: { shift: Shift }) {
  const { data, dispatch, s, lang, name } = useStore();
  const saved = (tankId: string) =>
    data.readings.find((r) => r.tankId === tankId && r.date === data.today && r.shift === shift);
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.tanks.map((t) => [t.id, String(saved(t.id)?.litres ?? "")])),
  );

  const isNumber = (raw: string) => raw.trim() !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0;
  const missing = data.tanks.filter((t) => !saved(t.id));
  const anySaved = missing.length < data.tanks.length;

  // Warnings compare with the level when the dialog opened, so they stay up after the value is saved.
  const [before] = useState(() => Object.fromEntries(data.tanks.map((t) => [t.id, { level: t.currentLitres, draft: drafts[t.id] }])));
  const warning = (tank: Tank, raw: string) => {
    if (raw.trim() === "" || raw === before[tank.id].draft) return "";
    if (!isNumber(raw)) return s.readings.invalid;
    const litres = Number(raw);
    if (litres > tank.capacity) return s.readings.warnCap;
    if (litres > before[tank.id].level + 0.5) return s.readings.warnRise;
    if (before[tank.id].level - litres > tank.capacity * 0.25) return s.readings.warnJump;
    return "";
  };

  // Only fields typed in here are saved, so an untouched value never overwrites someone else's reading.
  const edited = useRef(new Set<string>());
  const save = (tanks: Tank[]) => {
    const ready = tanks.filter((t) => {
      const raw = drafts[t.id];
      return edited.current.has(t.id) && isNumber(raw) && Number(raw) <= t.capacity && Number(raw) !== saved(t.id)?.litres;
    });
    if (!ready.length) return;
    ready.forEach((t) => edited.current.delete(t.id));
    dispatch({ type: "saveReadings", shift, values: Object.fromEntries(ready.map((t) => [t.id, Number(drafts[t.id])])) });
  };
  useSaveOnClose(() => save(data.tanks));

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
        return (
          <div key={tank.id} className="card space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <label htmlFor={`r-${tank.id}`} className="text-xl font-extrabold">{name(chem)}</label>
                <div className="text-sm text-muted">
                  {s.readings.last}:{" "}
                  <span className="num font-bold">{tank.currentLitres} L</span>
                </div>
              </div>
              <div className="text-sm font-bold text-muted">
                <span className="num">{tank.capacity} L</span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <input
                id={`r-${tank.id}`}
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={raw}
                onChange={(e) => { edited.current.add(tank.id); setDrafts({ ...drafts, [tank.id]: e.target.value }); }}
                onBlur={() => save([tank])}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                className="field num text-xl font-black"
              />
              <span className="shrink-0 rounded-xl bg-page px-3.5 py-3 text-base font-bold text-muted">L</span>
            </div>
            {raw !== "" && Number(raw) === saved(tank.id)?.litres && (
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
