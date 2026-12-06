import { CheckCircle2, Droplet } from "lucide-react";
import { useState } from "react";
import { PROGRAMS } from "../data/mock";
import { PhotoField } from "../components/PhotoField";
import { KBadge, PageHeader, Stat } from "../components/ui";
import { carsSince, closedCycles, counterCars, cycleStats, formatMl, kBand, openCycle, PROGRAM_IDS, round, totalCars, treatedCars } from "../domain/calc";
import { useStore } from "../store";

export function Refill({ tankId: initial }: { tankId?: string }) {
  const { data, dispatch, s, name, toast, user } = useStore();
  const [tankId, setTankId] = useState(data.tanks.some((t) => t.id === initial) ? initial! : data.tanks[0].id);
  const [litres, setLitres] = useState("");
  const [cars, setCars] = useState({ p1: "", p2: "", p3: "" });
  const [total, setTotal] = useState("");
  // PLC counters are for the whole tunnel, so they stay filled when switching tank or after a refill.
  const [plc, setPlc] = useState({ p1: "", p2: "", p3: "" });
  const [photo, setPhoto] = useState<string>();
  const [by, setBy] = useState(user ? user.name : "");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [logged, setLogged] = useState<string | null>(null);

  const tank = data.tanks.find((t) => t.id === tankId)!;
  const chem = data.chemicals.find((c) => c.id === tank.chemId)!;
  const room = round(tank.capacity - tank.currentLitres);
  const cycle = openCycle(data, tankId);
  const recorded = carsSince(data, cycle?.start ?? data.today);
  const programs = PROGRAMS.filter((p) => chem.programs[p.id]);
  const allPrograms = programs.length === PROGRAMS.length;
  const isCount = (v: string) => v.trim() !== "" && Number.isInteger(Number(v)) && Number(v) >= 0;
  const closed = logged === tankId ? closedCycles(data, tankId).at(-1) : undefined;
  const stats = closed && cycleStats(closed);
  const treated = stats ? totalCars(treatedCars(stats.cars, chem)) : 0;

  // With counters saved at the last refill, this cycle's cars are the difference; otherwise they are typed this once.
  const start = cycle?.counterStart;
  const plcFilled = PROGRAM_IDS.every((p) => isCount(plc[p]));
  const plcNow = { p1: Number(plc.p1), p2: Number(plc.p2), p3: Number(plc.p3) };
  const lower = start && plcFilled ? PROGRAM_IDS.find((p) => plcNow[p] < start[p]) : undefined;
  const plcCars = start && plcFilled ? counterCars(start, plcNow) : null;
  const plcTreated = plcCars ? treatedCars(plcCars, chem) : null;

  // Copies the daily car counts since the last refill into the form; the person can still change them.
  const fillRecorded = () => {
    setTotal(String(totalCars(recorded)));
    setCars({ p1: String(recorded.p1), p2: String(recorded.p2), p3: String(recorded.p3) });
    setError("");
  };

  const confirm = () => {
    if (uploading) return;
    const added = Number(litres);
    const problem = !(added > 0) ? s.refill.errLitres
      : added > room ? s.refill.errRoom
      : !plcFilled ? s.refill.errPlc
      : lower ? s.refill.errPlcLower.replace("{p}", name(PROGRAMS.find((p) => p.id === lower)!)).replace("{n}", String(plcNow[lower])).replace("{m}", String(start![lower]))
      : !start && !(allPrograms ? isCount(total) : programs.every((p) => isCount(cars[p.id]))) ? allPrograms ? s.refill.errTotal : s.refill.errCars
      : !by.trim() ? s.refill.errBy
      : "";
    setError(problem);
    if (problem) return;
    const typed = allPrograms ? Number(total) : { p1: Number(cars.p1), p2: Number(cars.p2), p3: Number(cars.p3) };
    dispatch({ type: "refill", tankId, litres: added, cars: plcTreated ?? typed, by: by.trim(), photo, counter: plcNow });
    setPhoto(undefined);
    setLogged(tankId);
    setLitres("");
    setCars({ p1: "", p2: "", p3: "" });
    setTotal("");
    toast(`${name(chem)}: +${added} L`);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 text-lg">
      <PageHeader title={s.refill.title} subtitle={s.refill.subtitle} />

      <form className="card space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
        <div>
          <label className="label" htmlFor="rf-tank">{s.refill.tank}</label>
          <select id="rf-tank" value={tankId} disabled={uploading} onChange={(e) => { setTankId(e.target.value); setCars({ p1: "", p2: "", p3: "" }); setTotal(""); setPhoto(undefined); setError(""); }} className="field">
            {data.tanks.map((t) => (
              <option key={t.id} value={t.id}>
                {name(data.chemicals.find((c) => c.id === t.chemId)!)} ({t.currentLitres}/{t.capacity} L)
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="rf-litres">{s.refill.litres}</label>
          <input id="rf-litres" type="number" inputMode="decimal" step="any" min="0" value={litres} onChange={(e) => { setLitres(e.target.value); setError(""); }} className="field num text-2xl font-black" />
          <div className="mt-2 flex items-center justify-between gap-2 text-sm font-bold text-muted">
            <span>{s.refill.room}: <span className="num">{room} L</span></span>
            <button type="button" onClick={() => setLitres(String(room))} className="btn btn-outline">{s.refill.fill}</button>
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="label">{s.refill.plcTitle}</legend>
          <p className="text-sm text-muted">{s.refill.plcHint}</p>
          {PROGRAMS.map((p) => {
            const used = chem.programs[p.id];
            return (
              <div key={p.id} className="flex items-center justify-between gap-3">
                <label htmlFor={`rf-plc-${p.id}`} className="flex min-w-0 items-center gap-2.5 font-extrabold">
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
                  <span className="min-w-0">
                    {name(p)}
                    <span className="block text-sm font-bold text-muted">
                      {start && <>{s.refill.plcLast}: <span className="num">{start[p.id].toLocaleString("en-US")}</span></>}
                      {start && " · "}
                      {!used ? s.refill.plcUnused
                        : plcTreated ? <span className="num text-ink">{s.refill.plcCars.replace("{n}", plcTreated[p.id].toLocaleString("en-US"))}</span>
                        : null}
                    </span>
                  </span>
                </label>
                <input id={`rf-plc-${p.id}`} type="number" inputMode="numeric" min="0" step="1" value={plc[p.id]}
                  onChange={(e) => { setPlc({ ...plc, [p.id]: e.target.value }); setError(""); }}
                  className="field num w-40 shrink-0 text-center text-xl font-black" />
              </div>
            );
          })}
          {start && (
            <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-page p-3 text-sm font-bold">
              <span>{s.refill.plcTotal}: <span className="num">{plcTreated ? totalCars(plcTreated).toLocaleString("en-US") : "—"}</span></span>
              <span className="text-muted">{s.refill.recorded}: <span className="num">{totalCars(treatedCars(recorded, chem)).toLocaleString("en-US")}</span></span>
            </div>
          )}
        </fieldset>
        {!start && <p className="rounded-xl bg-warnbg p-3 text-sm font-bold text-warn">{s.refill.plcNoStart}</p>}
        {!start && (allPrograms ? (
        <div>
          <label className="label" htmlFor="rf-total">{s.refill.carsSince}</label>
          <input id="rf-total" type="number" inputMode="numeric" min="0" step="1" value={total} onChange={(e) => { setTotal(e.target.value); setError(""); }} className="field num text-2xl font-black" />
          <div className="mt-2 flex items-center justify-between gap-2 text-sm font-bold text-muted">
            <span>{s.refill.recorded}: <span className="num">{totalCars(recorded)}</span></span>
            <button type="button" onClick={fillRecorded} className="btn btn-outline">{s.refill.useRecorded}</button>
          </div>
        </div>
        ) : (
        <fieldset className="space-y-2">
          <legend className="label">{s.refill.carsSince}</legend>
          {programs.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3">
              <label htmlFor={`rf-cars-${p.id}`} className="flex items-center gap-2.5 font-extrabold">
                <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
                <span>
                  {name(p)}
                  <span className="block text-sm font-bold text-muted">
                    {s.refill.recorded}: <span className="num">{recorded[p.id]}</span>
                  </span>
                </span>
              </label>
              <input id={`rf-cars-${p.id}`} type="number" inputMode="numeric" min="0" step="1" value={cars[p.id]}
                onChange={(e) => { setCars({ ...cars, [p.id]: e.target.value }); setError(""); }}
                className="field num w-32 text-center text-xl font-black" />
            </div>
          ))}
          <div className="flex justify-end">
            <button type="button" onClick={fillRecorded} className="btn btn-outline text-sm">{s.refill.useRecorded}</button>
          </div>
        </fieldset>
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className="label">{s.refill.date}</span>
            <div className="field num flex items-center">{data.today}</div>
          </div>
          <div>
            <label className="label" htmlFor="rf-by">{s.refill.by}</label>
            <input id="rf-by" value={by} readOnly={!!user} onChange={(e) => setBy(e.target.value)} className="field read-only:cursor-default read-only:border-dashed read-only:opacity-75" />
          </div>
        </div>
        <PhotoField value={photo} onChange={setPhoto} onBusyChange={setUploading} />
        {error && <div role="alert" className="rounded-xl bg-critbg p-3 text-sm font-bold text-crit">{error}</div>}
        <button type="submit" disabled={uploading} className="btn btn-primary btn-big">
          <Droplet className="h-6 w-6" aria-hidden="true" />
          {s.refill.confirm}
        </button>
      </form>

      {stats && (
        <div className="card space-y-4 border-2 border-ok p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xl font-black text-ok">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              {s.refill.summary}
            </div>
            <KBadge k={stats.k} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label={s.refill.cars}>{treated}</Stat>
            <Stat label={s.refill.used}>{formatMl(stats.usedL)} mL</Stat>
            <Stat label={s.refill.lPerCar}>{treated ? formatMl(stats.usedL / treated, 1) : "—"}</Stat>
            <Stat label={s.refill.k}>{stats.k?.toFixed(2) ?? "—"}</Stat>
            <Stat label={s.refill.days}>{stats.days}</Stat>
          </div>
          <p className="text-sm font-bold text-muted">
            {stats.k === null ? s.refill.kNone
              : { good: s.refill.kGood, warn: s.refill.kWarn, bad: s.refill.kBad }[kBand(stats.k)]}
          </p>
        </div>
      )}
    </div>
  );
}
