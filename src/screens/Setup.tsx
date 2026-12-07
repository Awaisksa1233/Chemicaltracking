import { Check, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { NumberSetting, PageHeader, Segmented } from "../components/ui";
import { PROGRAMS } from "../data/mock";
import { freshData } from "../data/repository";
import { MAX_TANK_L, round } from "../domain/calc";
import { useConfirm } from "../components/Dialog";
import { useStore } from "../store";
import { ChecklistTemplates } from "./ChecklistTemplates";
import { InspectionTemplates } from "./InspectionTemplates";
import { Users } from "./Users";

type Tab = "chemicals" | "programs" | "checklists" | "inspections" | "users";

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
          ...(synced ? [{ value: "checklists" as const, label: s.ops.checklists.tab }, { value: "inspections" as const, label: s.ops.inspections.title }, { value: "users" as const, label: s.users.tab }] : []),
        ]}
      />
      {tab === "chemicals" && <Chemicals />}
      {tab === "programs" && <Programs />}
      {tab === "checklists" && <ChecklistTemplates />}
      {tab === "inspections" && <InspectionTemplates />}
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
