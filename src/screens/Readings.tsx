import { AlertTriangle, CheckCircle2, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader, Segmented } from "../components/ui";
import { go } from "../router";
import { useStore } from "../store";
import type { Shift, Tank } from "../types";

/** The parent keys this by shift, so drafts reset when the shift changes. */
export function Readings({ shift }: { shift: Shift }) {
  const { data, dispatch, s, lang, name, toast } = useStore();
  const saved = (tankId: string) =>
    data.readings.find((r) => r.tankId === tankId && r.date === data.today && r.shift === shift);
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.tanks.map((t) => [t.id, String(saved(t.id)?.litres ?? "")])),
  );

  const isNumber = (raw: string) => raw.trim() !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0;
  // Only values that fit the tank and differ from what is already saved for this shift.
  const changed = data.tanks.filter((t) => {
    const raw = drafts[t.id];
    return isNumber(raw) && Number(raw) <= t.capacity && Number(raw) !== saved(t.id)?.litres;
  });
  const missing = data.tanks.filter((t) => !saved(t.id));
  const anySaved = missing.length < data.tanks.length;

  const warning = (tank: Tank, raw: string) => {
    if (raw.trim() === "" || raw === String(saved(tank.id)?.litres)) return "";
    if (!isNumber(raw)) return s.readings.invalid;
    const litres = Number(raw);
    if (litres > tank.capacity) return s.readings.warnCap;
    if (litres > tank.currentLitres + 0.5) return s.readings.warnRise;
    if (tank.currentLitres - litres > tank.capacity * 0.25) return s.readings.warnJump;
    return "";
  };

  const [saving, setSaving] = useState(false);
  useEffect(() => setSaving(false), [data.readings]);
  const submit = () => {
    if (saving) return;
    setSaving(true);
    dispatch({
      type: "saveReadings",
      shift,
      values: Object.fromEntries(changed.map((t) => [t.id, Number(drafts[t.id])])),
    });
    toast(s.readings.saved);
    window.scrollTo({ top: 0 });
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
                onChange={(e) => setDrafts({ ...drafts, [tank.id]: e.target.value })}
                className="field num text-xl font-black"
              />
              <span className="shrink-0 rounded-xl bg-page px-3.5 py-3 text-base font-bold text-muted">L</span>
            </div>
            {warn && (
              <div className="flex items-center gap-2 rounded-xl bg-warnbg p-3 text-sm font-bold text-warn">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                {warn}
              </div>
            )}
          </div>
        );
      })}

      <button type="button" onClick={submit} disabled={!changed.length || saving} className="btn btn-primary btn-big">
        <Save className="h-6 w-6" aria-hidden="true" />
        {s.readings.submit}
        <span className="num text-base">({changed.length} {s.readings.entered})</span>
      </button>
    </div>
  );
}
