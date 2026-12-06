import { Check, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { NumberSetting, PageHeader, Segmented } from "../components/ui";
import { PROGRAMS } from "../data/mock";
import { freshData } from "../data/repository";
import { isCounter, MAX_TANK_L, openCycle, PROGRAM_IDS, round } from "../domain/calc";
import type { ProgramCounts, Tank } from "../types";
import { useConfirm } from "../components/Dialog";
import { useStore } from "../store";
import { ChecklistTemplates } from "./ChecklistTemplates";
import { Users } from "./Users";

type Tab = "chemicals" | "programs" | "counters" | "checklists" | "users";

export function Setup() {
  const { dispatch, s, synced } = useStore();
  const [tab, setTab] = useState<Tab>("chemicals");
  const { confirm } = useConfirm();

  const reset = async () => {
    if (await confirm(s.setup.resetConfirm)) dispatch({ type: "replace", data: freshData() });
  };

  return (
    <div className="space-y-5">
      <PageHeader title={s.setup.title} subtitle={s.setup.subtitle}>
        {!synced && (
          <button type="button" onClick={() => void reset()} className="btn btn-outline">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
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
          { value: "counters", label: s.setup.tabCounters },
          ...(synced ? [{ value: "checklists" as const, label: s.ops.checklists.tab }, { value: "users" as const, label: s.users.tab }] : []),
        ]}
      />
      {tab === "chemicals" && <Chemicals />}
      {tab === "programs" && <Programs />}
      {tab === "counters" && <Counters />}
      {tab === "checklists" && <ChecklistTemplates />}
      {tab === "users" && <Users />}
    </div>
  );
}

function Chemicals() {
  const { data, dispatch, s, name } = useStore();
  return (
    <div className="card overflow-x-auto p-5">
      <table className="stack w-full border-collapse lg:min-w-[640px]">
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
                  {active ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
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

/** PLC counters at each tank's last refill: the starting point the next refill subtracts from. */
function Counters() {
  const { data, s } = useStore();
  return (
    <div className="card space-y-3 p-5">
      <p className="text-sm text-muted">{s.setup.countersHint}</p>
      {data.tanks.map((t) => (
        <CounterRow key={`${t.id}:${JSON.stringify(openCycle(data, t.id)?.counterStart ?? null)}`} tank={t} />
      ))}
    </div>
  );
}

function CounterRow({ tank }: { tank: Tank }) {
  const { data, dispatch, s, name, toast } = useStore();
  const chem = data.chemicals.find((c) => c.id === tank.chemId)!;
  const cycle = openCycle(data, tank.id);
  const saved = cycle?.counterStart;
  const show = (c?: ProgramCounts) => ({ p1: c ? String(c.p1) : "", p2: c ? String(c.p2) : "", p3: c ? String(c.p3) : "" });
  const [values, setValues] = useState(show(saved));
  const counter = { p1: Number(values.p1), p2: Number(values.p2), p3: Number(values.p3) };
  const valid = PROGRAM_IDS.every((p) => values[p].trim() !== "") && isCounter(counter);
  const changed = PROGRAM_IDS.some((p) => values[p] !== show(saved)[p]);
  if (!cycle) return null;

  const save = () => {
    if (!valid) return;
    dispatch({ type: "setCounterStart", tankId: tank.id, counter });
    toast(s.setup.countersSaved);
  };

  return (
    <form className="space-y-3 rounded-xl border border-line bg-page p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="font-extrabold">{name(chem)}</div>
        <div className="text-xs font-bold text-muted">
          <span className="num">{s.setup.countersSince.replace("{d}", cycle.start)}</span>
          {!saved && <> · <span className="text-warn">{s.setup.countersNotSet}</span></>}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        {PROGRAMS.map((p) => (
          <label key={p.id} className="text-sm font-bold">
            <span className="mb-1 flex items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
              {name(p)}
            </span>
            <input type="number" inputMode="numeric" min="0" step="1" value={values[p.id]} aria-label={`${name(chem)} ${name(p)}`}
              onChange={(e) => setValues({ ...values, [p.id]: e.target.value })} className="field num" />
          </label>
        ))}
        <button type="submit" disabled={!valid || !changed} className="btn btn-primary">{s.setup.countersSave}</button>
      </div>
    </form>
  );
}
