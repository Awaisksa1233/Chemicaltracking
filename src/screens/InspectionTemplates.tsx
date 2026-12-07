import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Loading } from "../components/OpsGate";
import { Pill } from "../components/ui";
import { send, useOps } from "../data/ops";
import type { InspectionTemplate } from "../domain/ops";
import { useStore } from "../store";

/** Setup → Inspections (managers): what each inspection rates. */
export function InspectionTemplates() {
  const { s } = useStore();
  const t = s.ops.inspections;
  const { data, error, reload } = useOps<{ templates: InspectionTemplate[] }>("/api/ops/inspection-templates");
  const [adding, setAdding] = useState(false);
  if (!data) return <Loading error={error} retry={() => void reload()} />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t.hint}</p>
      <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} className="btn btn-primary">
        <Plus className="h-4 w-4" aria-hidden="true" />{t.newTemplate}
      </button>
      {adding && <TemplateForm onDone={() => { setAdding(false); void reload(); }} />}
      {data.templates.map((x) => <TemplateCard key={x.id} template={x} onReload={reload} />)}
    </div>
  );
}

function TemplateCard({ template, onReload }: { template: InspectionTemplate; onReload: () => Promise<void> }) {
  const { s, toast } = useStore();
  const c = s.ops.checklists;
  const [editing, setEditing] = useState(false);
  const toggle = async () => {
    const r = await send(`/api/ops/inspection-templates/${template.id}`, "PATCH", { active: !template.active });
    if (!r.ok) toast(r.error || s.ops.failed);
    await onReload();
  };
  return (
    <div className="card space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-lg font-extrabold">{template.name}</div>
          <div className="num text-sm text-muted">{template.items.length}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={template.active ? "ok" : "warn"}>{template.active ? c.active : c.archived}</Pill>
          <button type="button" onClick={() => setEditing(!editing)} className="btn btn-outline">{s.ops.tasks.edit}</button>
          <button type="button" onClick={() => void toggle()} className="btn btn-outline">{template.active ? s.ops.supplies.archive : s.ops.supplies.restore}</button>
        </div>
      </div>
      {editing && <TemplateForm template={template} onDone={() => { setEditing(false); void onReload(); }} />}
    </div>
  );
}

function TemplateForm({ template, onDone }: { template?: InspectionTemplate; onDone: () => void }) {
  const { s, toast } = useStore();
  const t = s.ops.inspections;
  const c = s.ops.checklists;
  const [name, setName] = useState(template?.name ?? "");
  const [items, setItems] = useState<string[]>(template?.items ?? [""]);
  const [busy, setBusy] = useState(false);
  const clean = items.map((i) => i.trim()).filter(Boolean);
  const valid = name.trim() !== "" && clean.length > 0;
  const id = `it-name-${template?.id ?? "new"}`;

  const save = async () => {
    setBusy(true);
    const body = { name, items: clean };
    const r = template
      ? await send(`/api/ops/inspection-templates/${template.id}`, "PATCH", body)
      : await send("/api/ops/inspection-templates", "POST", body);
    setBusy(false);
    if (!r.ok) return toast(r.error || s.ops.failed);
    toast(t.saved);
    onDone();
  };

  return (
    <form className="space-y-3 rounded-xl border border-line p-3" onSubmit={(e) => { e.preventDefault(); if (valid) void save(); }}>
      <div>
        <label className="label" htmlFor={id}>{c.name}</label>
        <input id={id} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="field" />
      </div>
      <ul className="space-y-2">
        {items.map((item, n) => (
          <li key={n} className="flex items-center gap-2">
            <input value={item} maxLength={200} placeholder={c.itemPh} aria-label={c.itemPh}
              onChange={(e) => setItems(items.map((it, i) => (i === n ? e.target.value : it)))} className="field min-w-0 flex-1 text-sm font-normal" />
            <button type="button" aria-label={c.removeItem} onClick={() => setItems(items.filter((_, i) => i !== n))} className="btn btn-outline px-0">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={items.length >= 60} onClick={() => setItems([...items, ""])} className="btn btn-outline">
          <Plus className="h-4 w-4" aria-hidden="true" />{c.addItem}
        </button>
        <button type="submit" disabled={busy || !valid} className="btn btn-primary">{s.ops.save}</button>
      </div>
      {!valid && <p className="text-xs text-muted">{c.needItems}</p>}
    </form>
  );
}
