import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { PhotoField } from "../components/PhotoField";
import { PageHeader, Stat } from "../components/ui";
import { PROGRAMS } from "../data/mock";
import { totalCars } from "../domain/calc";
import { go } from "../router";
import { useStore } from "../store";
import type { ProgramCounts } from "../types";

export function CarCount() {
  const { data, dispatch, s, name, toast } = useStore();
  const today = data.carDays.find((d) => d.date === data.today)!;
  const [drafts, setDrafts] = useState({
    p1: String(today.cars.p1), p2: String(today.cars.p2), p3: String(today.cars.p3),
  });
  const [note, setNote] = useState(today.note);
  const [photo, setPhoto] = useState(today.photo);

  const count = (raw: string) => Math.max(0, Math.floor(Number(raw) || 0));
  const cars: ProgramCounts = { p1: count(drafts.p1), p2: count(drafts.p2), p3: count(drafts.p3) };

  const save = () => {
    dispatch({ type: "saveCarDay", cars, note: note.trim(), photo });
    toast(s.cars.saved);
    go("home");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 text-lg">
      <PageHeader title={s.cars.title} subtitle={s.cars.subtitle} />

      <div className="card p-4 text-center">
        <Stat label={s.cars.entered}>{totalCars(cars)}</Stat>
      </div>

      <form className="card space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {PROGRAMS.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-4">
            <label htmlFor={`cc-${p.id}`} className="flex items-center gap-2.5 font-extrabold">
              <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
              {name(p)}
            </label>
            <div className="flex items-center gap-2">
              <input
                id={`cc-${p.id}`}
                type="number"
                inputMode="numeric"
                min="0"
                value={drafts[p.id]}
                onChange={(e) => setDrafts({ ...drafts, [p.id]: e.target.value })}
                className="field num w-28 text-center text-xl font-black"
              />
              <span className="text-sm font-bold text-muted">{s.cars.unit}</span>
            </div>
          </div>
        ))}
        <div className="border-t border-line pt-3">
          <label className="label" htmlFor="cc-note">{s.cars.note}</label>
          <input id="cc-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={s.cars.notePh} className="field text-base font-normal" />
        </div>
        <PhotoField value={photo} onChange={setPhoto} />
        <button type="submit" className="btn btn-primary btn-big">
          <CheckCircle2 className="h-6 w-6" />
          {s.cars.save}
        </button>
      </form>
    </div>
  );
}
