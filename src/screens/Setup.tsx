import { Check, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { NumberSetting, PageHeader, Segmented } from "../components/ui";
import { PROGRAMS } from "../data/mock";
import { freshData } from "../data/repository";
import { MAX_TANK_L, round } from "../domain/calc";
import { useStore } from "../store";
import { Users } from "./Users";

type Tab = "chemicals" | "programs" | "pumps" | "users";

export function Setup() {
  const { dispatch, s, synced } = useStore();
  const [tab, setTab] = useState<Tab>("chemicals");

  const reset = () => {
    if (window.confirm(s.setup.resetConfirm)) dispatch({ type: "replace", data: freshData() });
  };

  return (
    <div className="space-y-5">
      <PageHeader title={s.setup.title} subtitle={s.setup.subtitle}>
        {!synced && (
          <button type="button" onClick={reset} className="btn btn-outline">
            <RotateCcw className="h-4 w-4" />
            {s.setup.reset}
          </button>
        )}
      </PageHeader>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "chemicals", label: s.setup.tabChemicals },
          { value: "programs", label: s.setup.tabPrograms },
          { value: "pumps", label: s.setup.tabPumps },
          ...(synced ? [{ value: "users" as const, label: s.users.tab }] : []),
        ]}
      />
      {tab === "chemicals" && <Chemicals />}
      {tab === "programs" && <Programs />}
      {tab === "pumps" && <Pumps />}
      {tab === "users" && <Users />}
    </div>
  );
}

function Chemicals() {
  const { data, dispatch, s, name } = useStore();
  return (
    <div className="card overflow-x-auto p-5">
      <table className="stack w-full border-collapse sm:min-w-[640px]">
        <thead>
          <tr>
            {[s.setup.chemical, s.setup.stage, s.setup.capacity, s.setup.leadTime, s.setup.safety, s.setup.dose].map((h) => (
              <th key={h} className="th">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.chemicals.map((c) => (
            <tr key={c.id} className="border-t border-line">
              <td data-label={s.setup.chemical} className="td font-bold">{name(c)}</td>
              <td data-label={s.setup.stage} className="td">{s.stage[c.stage]}</td>
              <td data-label={s.setup.capacity} className="td">
                {data.tanks.filter((t) => t.chemId === c.id).map((t) => (
                  // Capacity cannot go below what is in the tank now.
                  <NumberSetting key={t.id} label={`${name(c)} ${s.setup.capacity}`} value={t.capacity} min={Math.max(1, t.currentLitres)} max={MAX_TANK_L}
                    onCommit={(capacity) => dispatch({ type: "updateTank", id: t.id, patch: { capacity } })} />
                ))}
              </td>
              <td data-label={s.setup.leadTime} className="td">
                <NumberSetting label={`${name(c)} ${s.setup.leadTime}`} value={c.leadTime} min={0}
                  onCommit={(leadTime) => dispatch({ type: "updateChemical", id: c.id, patch: { leadTime } })} />
              </td>
              <td data-label={s.setup.safety} className="td">
                <NumberSetting label={`${name(c)} ${s.setup.safety}`} value={c.safetyDays} min={0}
                  onCommit={(safetyDays) => dispatch({ type: "updateChemical", id: c.id, patch: { safetyDays } })} />
              </td>
              <td data-label={s.setup.dose} className="td">
                <NumberSetting label={`${name(c)} ${s.setup.dose}`} value={round(c.dose * 1000, 2)} min={0.1} step={1}
                  onCommit={(ml) => dispatch({ type: "updateChemical", id: c.id, patch: { dose: ml / 1000 } })} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Programs() {
  const { data, dispatch, s, name } = useStore();
  return (
    <div className="card space-y-3 p-5">
      <p className="text-sm text-muted">{s.setup.programHint}</p>
      {data.chemicals.map((c) => (
        <div key={c.id} className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-page p-4 sm:flex-row sm:items-center">
          <div>
            <div className="font-extrabold">{name(c)}</div>
            <div className="text-xs text-muted">{s.stage[c.stage]}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {PROGRAMS.map((p) => {
              const active = c.programs[p.id];
              return (
                <button key={p.id} type="button" aria-pressed={active}
                  onClick={() => dispatch({ type: "toggleProgram", chemId: c.id, programId: p.id })}
                  className={`btn ${active ? "btn-primary" : "btn-outline text-muted"}`}>
                  {active ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {name(p)}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function Pumps() {
  const { data, dispatch, s, toast } = useStore();
  const [pump, setPump] = useState("Red Fox Pump");
  const [seconds, setSeconds] = useState("30");
  const [litres, setLitres] = useState("");
  const rate = (l: number, sec: number) => ((l / sec) * 60).toFixed(2);
  const valid = pump.trim() !== "" && Number(seconds) > 0 && Number(litres) > 0;

  const add = () => {
    if (!valid) return;
    dispatch({ type: "addPumpLog", pump: pump.trim(), seconds: Number(seconds), litres: Number(litres) });
    toast(`${pump.trim()}: ${rate(Number(litres), Number(seconds))} L/min`);
    setLitres("");
  };

  return (
    <div className="space-y-4">
      <form className="card grid items-end gap-3 p-5 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <div>
          <label className="label" htmlFor="pump">{s.setup.pump}</label>
          <input id="pump" value={pump} onChange={(e) => setPump(e.target.value)} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="seconds">{s.setup.seconds}</label>
          <input id="seconds" type="number" value={seconds} onChange={(e) => setSeconds(e.target.value)} className="field num" />
        </div>
        <div>
          <label className="label" htmlFor="output">{s.setup.output}</label>
          <input id="output" type="number" step="any" value={litres} onChange={(e) => setLitres(e.target.value)} className="field num" />
        </div>
        <button type="submit" disabled={!valid} className="btn btn-primary">{s.setup.logRun}</button>
      </form>
      <div className="card overflow-x-auto p-5">
        <h3 className="mb-3 font-bold">{s.setup.pumpLog}</h3>
        <table className="stack w-full border-collapse sm:min-w-[560px]">
          <thead>
            <tr>
              {[s.setup.date, s.setup.pump, s.setup.seconds, s.setup.output, s.setup.rate].map((h) => (
                <th key={h} className="th">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.pumpLogs.map((log) => (
              <tr key={log.id} className="border-t border-line">
                <td data-label={s.setup.date} className="td num">{log.date}</td>
                <td data-label={s.setup.pump} className="td font-bold">{log.pump}</td>
                <td data-label={s.setup.seconds} className="td num">{log.seconds}</td>
                <td data-label={s.setup.output} className="td num">{log.litres.toFixed(2)}</td>
                <td data-label={s.setup.rate} className="td num font-black text-crimson">{rate(log.litres, log.seconds)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
