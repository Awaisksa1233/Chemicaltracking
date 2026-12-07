import { CheckCircle2 } from "lucide-react";
import { useRef, useState } from "react";
import { PhotoField } from "../components/PhotoField";
import { PageHeader, Stat, useSaveOnClose } from "../components/ui";
import { PROGRAMS } from "../data/mock";
import { totalCars } from "../domain/calc";
import { closeDialog } from "../router";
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
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(false);

  // Only whole numbers of 0 or more; anything else blocks Save instead of being saved as 0.
  const isCount = (raw: string) => raw.trim() !== "" && Number.isInteger(Number(raw)) && Number(raw) >= 0;
  const valid = PROGRAMS.every((p) => isCount(drafts[p.id]));
  const count = (raw: string) => (isCount(raw) ? Number(raw) : 0);
  const cars: ProgramCounts = { p1: count(drafts.p1), p2: count(drafts.p2), p3: count(drafts.p3) };

  // Typing saves by itself; the button is what marks the day as confirmed.
  const edited = useRef(false);
  const autoSave = (nextPhoto = photo) => {
    if (!edited.current) return;
    setError(!valid);
    if (!valid) return;
    edited.current = false;
    dispatch({ type: "saveCarDay", cars, note: note.trim(), photo: nextPhoto, confirm: false });
  };
  useSaveOnClose(() => autoSave());

  const confirm = () => {
    if (uploading) return;
    setError(!valid);
    if (!valid) return;
    if (!today.confirmed || edited.current) {
      edited.current = false;
      dispatch({ type: "saveCarDay", cars, note: note.trim(), photo });
      toast(s.cars.saved);
    }
    closeDialog();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 text-lg">
      <PageHeader title={s.cars.title} subtitle={s.cars.subtitle} />

      <div className="card p-4 text-center">
        <Stat label={s.cars.entered}>{totalCars(cars)}</Stat>
      </div>

      <form className="card space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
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
                step="1"
                aria-invalid={error && !isCount(drafts[p.id])}
                value={drafts[p.id]}
                onChange={(e) => { edited.current = true; setDrafts({ ...drafts, [p.id]: e.target.value }); }}
                onBlur={() => autoSave()}
                className="field num w-28 text-center text-xl font-black"
              />
              <span className="text-sm font-bold text-muted">{s.cars.unit}</span>
            </div>
          </div>
        ))}
        <div className="border-t border-line pt-3">
          <label className="label" htmlFor="cc-note">{s.cars.note}</label>
          <input id="cc-note" value={note} onChange={(e) => { edited.current = true; setNote(e.target.value); }} onBlur={() => autoSave()} placeholder={s.cars.notePh} className="field text-base font-normal" />
        </div>
        <PhotoField value={photo} onChange={(next) => { edited.current = true; setPhoto(next); autoSave(next); }} onBusyChange={setUploading} />
        {error && <div role="alert" className="rounded-xl bg-critbg p-3 text-sm font-bold text-crit">{s.cars.invalid}</div>}
        <p className="text-center text-sm text-muted">{s.dialog.autoSave}</p>
        <button type="submit" disabled={uploading} className="btn btn-primary btn-big">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          {today.confirmed ? s.dialog.done : s.cars.save}
        </button>
      </form>
    </div>
  );
}
