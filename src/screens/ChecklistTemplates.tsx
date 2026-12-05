import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Loading } from "../components/OpsGate";
import { Pill } from "../components/ui";
import { send, useOps } from "../data/ops";
import { CHECKLIST_SHIFTS, type ChecklistShift, type Template, type TemplateItem } from "../domain/ops";
import { useStore } from "../store";

/** Setup → Checklists (managers): what each daily checklist contains. */
export function ChecklistTemplates() {
  const { s } = useStore();
  const { data, error, reload } = useOps<{ templates: Template[] }>("/api/ops/checklist-templates");
  const [adding, setAdding] = useState(false);
  if (!data) return <Loading error={error} retry={() => void reload()} />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{s.ops.checklists.hint}</p>
      <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} className="btn btn-primary">
        <Plus className="h-4 w-4" aria-hidden="true" />{s.ops.checklists.newTemplate}
      </button>
      {adding && <TemplateForm onDone={() => { setAdding(false); void reload(); }} />}
      {data.templates.map((t) => <TemplateCard key={t.id} template={t} onReload={reload} />)}
    </div>
  );
}

function TemplateCard({ template, onReload }: { template: Template; onReload: () => Promise<void> }) {
  const { s, toast } = useStore();
  const [editing, setEditing] = useState(false);
  const toggle = async () => {
    const r = await send(`/api/ops/checklist-templates/${template.id}`, "PATCH", { active: !template.active });
    if (!r.ok) toast(r.error || s.ops.failed);
    await onReload();
  };
  return (
    <div className="card space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-lg font-extrabold">{template.name}</div>
          <div className="text-sm text-muted">{s.ops.checklists.shift[template.shift]} · <span className="num">{template.items.length}</span></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={template.active ? "ok" : "warn"}>{template.active ? s.ops.checklists.active : s.ops.checklists.archived}</Pill>
          <button type="button" onClick={() => setEditing(!editing)} className="btn btn-outline">{s.ops.tasks.edit}</button>
          <button type="button" onClick={() => void toggle()} className="btn btn-outline">{template.active ? s.ops.checklists.archived : s.ops.checklists.active}</button>
        </div>
      </div>
      {editing && <TemplateForm template={template} onDone={() => { setEditing(false); void onReload(); }} />}
    </div>
  );
}

function TemplateForm({ template, onDone }: { template?: Template; onDone: () => void }) {
  const { s, toast } = useStore();
  const [name, setName] = useState(template?.name ?? "");
  const [shift, setShift] = useState<ChecklistShift>(template?.shift ?? "opening");
  const [items, setItems] = useState<TemplateItem[]>(template?.items ?? [{ text: "", requiresPhoto: false }]);
  const [busy, setBusy] = useState(false);
  const clean = items.filter((i) => i.text.trim()).map((i) => ({ text: i.text.trim(), requiresPhoto: i.requiresPhoto }));
  const valid = name.trim() !== "" && clean.length > 0;
  const setItem = (n: number, patch: Partial<TemplateItem>) => setItems(items.map((it, i) => (i === n ? { ...it, ...patch } : it)));

  const save = async () => {
    setBusy(true);
    const body = { name, shift, items: clean };
    const r = template
      ? await send(`/api/ops/checklist-templates/${template.id}`, "PATCH", body)
      : await send("/api/ops/checklist-templates", "POST", body);
    setBusy(false);
    if (!r.ok) return toast(r.error || s.ops.failed);
    toast(s.ops.checklists.saved);
    onDone();
  };

  return (
    <form className="space-y-3 rounded-xl border border-line p-3" onSubmit={(e) => { e.preventDefault(); if (valid) void save(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`tf-name-${template?.id ?? "new"}`}>{s.ops.checklists.name}</label>
          <input id={`tf-name-${template?.id ?? "new"}`} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="field" />
        </div>
        <div>
          <label className="label" htmlFor={`tf-shift-${template?.id ?? "new"}`}>{s.ops.checklists.shiftLabel}</label>
          <select id={`tf-shift-${template?.id ?? "new"}`} value={shift} onChange={(e) => setShift(e.target.value as ChecklistShift)} className="field">
            {CHECKLIST_SHIFTS.map((v) => <option key={v} value={v}>{s.ops.checklists.shift[v]}</option>)}
          </select>
        </div>
      </div>
      <ul className="space-y-2">
        {items.map((it, n) => (
          <li key={n} className="flex flex-wrap items-center gap-2">
            <input value={it.text} maxLength={200} placeholder={s.ops.checklists.itemPh} aria-label={s.ops.checklists.itemPh}
              onChange={(e) => setItem(n, { text: e.target.value })} className="field min-w-0 flex-1 text-sm font-normal" />
            <label className="flex items-center gap-1.5 text-xs font-bold text-muted">
              <input type="checkbox" checked={it.requiresPhoto} onChange={(e) => setItem(n, { requiresPhoto: e.target.checked })} className="h-5 w-5" />
              {s.ops.checklists.photoRequired}
            </label>
            <button type="button" aria-label={s.ops.checklists.removeItem} onClick={() => setItems(items.filter((_, i) => i !== n))} className="btn btn-outline px-0">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setItems([...items, { text: "", requiresPhoto: false }])} className="btn btn-outline">
          <Plus className="h-4 w-4" aria-hidden="true" />{s.ops.checklists.addItem}
        </button>
        <button type="submit" disabled={busy || !valid} className="btn btn-primary">{s.ops.save}</button>
      </div>
      {!valid && <p className="text-xs text-muted">{s.ops.checklists.needItems}</p>}
    </form>
  );
}
