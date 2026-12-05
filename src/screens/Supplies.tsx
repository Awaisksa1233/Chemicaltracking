import { History, Minus, PackagePlus, Plus, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { Loading, OpsGate } from "../components/OpsGate";
import { PageHeader, Pill } from "../components/ui";
import { send, useOps } from "../data/ops";
import { isLow, nextStatus, siteTime, suggestedQty, type Supply, type SupplyMove, type SupplyOrder } from "../domain/ops";
import { useConfirm } from "../components/Dialog";
import { useStore } from "../store";
import { canOps } from "../domain/permissions";

interface SupplyData { supplies: Supply[]; moves: SupplyMove[]; low: number }

export function Supplies() {
  return <OpsGate><Inner /></OpsGate>;
}

function Inner() {
  const { s, role } = useStore();
  const stock = useOps<SupplyData>("/api/ops/supplies");
  const ord = useOps<{ orders: SupplyOrder[] }>("/api/ops/supply-orders");
  const [adding, setAdding] = useState(false);
  const [archived, setArchived] = useState(false);
  const reload = async () => { await Promise.all([stock.reload(), ord.reload()]); };
  if (!stock.data || !ord.data) return <Loading error={stock.error || ord.error} retry={() => void reload()} />;

  const items = stock.data.supplies.filter((x) => x.active || archived);
  return (
    <div className="space-y-5">
      <PageHeader title={s.ops.supplies.title} subtitle={s.ops.supplies.subtitle}>
        {canOps(role, "supplyEdit") && (
          <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} className="btn btn-primary">
            <Plus className="h-4 w-4" aria-hidden="true" />{s.ops.supplies.newItem}
          </button>
        )}
      </PageHeader>
      {adding && <NewItem onDone={() => { setAdding(false); void reload(); }} />}
      <div className="space-y-3">
        {!items.length && <div className="card p-6 text-center text-muted">{s.ops.supplies.none}</div>}
        {items.map((x) => <SupplyCard key={x.id} supply={x} onReload={reload} />)}
        {canOps(role, "supplyEdit") && (
          <label className="flex items-center gap-2 text-sm font-bold text-muted">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} className="h-5 w-5" />{s.ops.supplies.show}
          </label>
        )}
      </div>
      <Orders orders={ord.data.orders} onReload={reload} />
      <section className="card space-y-2 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted"><History className="h-4 w-4" aria-hidden="true" />{s.ops.supplies.moves}</h2>
        {!stock.data.moves.length && <p className="text-sm text-muted">{s.ops.supplies.noMoves}</p>}
        {stock.data.moves.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-sm">
            <span><span className="font-bold">{m.supplyName}</span> <span className="text-muted">{m.reason}</span></span>
            <span className="text-xs text-muted"><span className={`num font-bold ${m.delta < 0 ? "text-crit" : "text-ok"}`}>{m.delta > 0 ? "+" : ""}{m.delta} {m.unit}</span> · {m.byName} · <span className="num">{siteTime(m.at)}</span></span>
          </div>
        ))}
      </section>
    </div>
  );
}

function NewItem({ onDone }: { onDone: () => void }) {
  const { s, toast } = useStore();
  const [form, setForm] = useState({ name: "", unit: "pcs", qty: "0", minQty: "0" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const r = await send("/api/ops/supplies", "POST", { name: form.name, unit: form.unit, qty: Number(form.qty), minQty: Number(form.minQty) });
    setBusy(false);
    if (!r.ok) return toast(r.error || s.ops.failed);
    toast(s.ops.supplies.created);
    onDone();
  };
  return (
    <form className="card grid gap-3 p-4 sm:grid-cols-4 sm:items-end sm:p-5" onSubmit={(e) => { e.preventDefault(); if (form.name.trim()) void submit(); }}>
      <div><label className="label" htmlFor="si-n">{s.ops.supplies.name}</label><input id="si-n" autoFocus maxLength={80} value={form.name} onChange={set("name")} className="field" /></div>
      <div><label className="label" htmlFor="si-u">{s.ops.supplies.unit}</label><input id="si-u" maxLength={20} value={form.unit} onChange={set("unit")} className="field" /></div>
      <div><label className="label" htmlFor="si-q">{s.ops.supplies.startQty}</label><input id="si-q" type="number" min={0} step="any" value={form.qty} onChange={set("qty")} className="field num" /></div>
      <div><label className="label" htmlFor="si-m">{s.ops.supplies.minQty}</label><input id="si-m" type="number" min={0} step="any" value={form.minQty} onChange={set("minQty")} className="field num" /></div>
      <button type="submit" disabled={busy || !form.name.trim()} className="btn btn-primary sm:col-span-4">{s.ops.supplies.createItem}</button>
    </form>
  );
}

function SupplyCard({ supply: x, onReload }: { supply: Supply; onReload: () => Promise<void> }) {
  const { s, role, toast } = useStore();
  const [amount, setAmount] = useState("1");
  const [reason, setReason] = useState("");
  const [order, setOrder] = useState<string>();
  // One stock change or order request at a time, so a double tap is not sent twice.
  const [busy, setBusy] = useState(false);
  const low = x.active && isLow(x);
  const n = Number(amount);

  const adjust = async (sign: 1 | -1) => {
    if (!(n > 0) || busy) return;
    setBusy(true);
    try {
      const r = await send(`/api/ops/supplies/${x.id}`, "PATCH", { adjust: sign * n, reason });
      if (!r.ok) return toast(r.error || s.ops.failed);
      toast(s.ops.supplies.adjusted);
      setReason("");
      await onReload();
    } finally { setBusy(false); }
  };
  const request = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await send("/api/ops/supply-orders", "POST", { supplyId: x.id, qty: Number(order) });
      if (!r.ok) return toast(r.error || s.ops.failed);
      toast(s.ops.supplies.requested);
      setOrder(undefined);
      await onReload();
    } finally { setBusy(false); }
  };
  const edit = async (body: Record<string, unknown>) => {
    const r = await send(`/api/ops/supplies/${x.id}`, "PATCH", body);
    if (!r.ok) toast(r.error || s.ops.failed);
    await onReload();
  };

  return (
    <div className={`card space-y-3 p-4 sm:p-5 ${low ? "border-warn" : ""} ${x.active ? "" : "opacity-60"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-lg font-extrabold">{x.name}</div>
          <div className="text-sm text-muted">{s.ops.supplies.min}: <span className="num">{x.minQty} {x.unit}</span>{x.onOrder > 0 && <> · {s.ops.supplies.onOrder.replace("{q}", String(x.onOrder))}</>}</div>
        </div>
        <div className="flex items-center gap-3">
          {low && <Pill tone="warn">{s.ops.supplies.low}</Pill>}
          <div className="num text-3xl font-black">{x.qty} <span className="text-base font-bold text-muted">{x.unit}</span></div>
        </div>
      </div>
      {x.active && (
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor={`am-${x.id}`}>{s.ops.supplies.amount}</label>
            <input id={`am-${x.id}`} type="number" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="field num w-28" />
          </div>
          <input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder={s.ops.supplies.reason} aria-label={s.ops.supplies.reason} className="field min-w-0 flex-1 text-sm font-normal" />
          <button type="button" disabled={busy || !(n > 0)} onClick={() => void adjust(-1)} className="btn btn-outline"><Minus className="h-4 w-4" aria-hidden="true" />{s.ops.supplies.use}</button>
          <button type="button" disabled={busy || !(n > 0)} onClick={() => void adjust(1)} className="btn btn-outline"><Plus className="h-4 w-4" aria-hidden="true" />{s.ops.supplies.addStock}</button>
          {canOps(role, "orderRequest") && <button type="button" onClick={() => setOrder(order === undefined ? String(suggestedQty(x) || x.minQty || 1) : undefined)} className="btn btn-outline"><PackagePlus className="h-4 w-4" aria-hidden="true" />{s.ops.supplies.requestOrder}</button>}
        </div>
      )}
      {order !== undefined && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void request(); }}>
          <div>
            <label className="label" htmlFor={`oq-${x.id}`}>{s.ops.supplies.orderQty}</label>
            <input id={`oq-${x.id}`} type="number" min={0} step="any" autoFocus value={order} onChange={(e) => setOrder(e.target.value)} className="field num w-28" />
          </div>
          <button type="submit" disabled={busy || !(Number(order) > 0)} className="btn btn-primary">{s.ops.supplies.requestOrder}</button>
        </form>
      )}
      {canOps(role, "supplyEdit") && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <label className="text-xs font-bold text-muted" htmlFor={`mn-${x.id}`}>{s.ops.supplies.minQty}</label>
          <MinInput id={`mn-${x.id}`} value={x.minQty} onCommit={(v) => void edit({ minQty: v })} />
          <button type="button" onClick={() => void edit({ active: !x.active })} className="btn btn-outline">{x.active ? s.ops.supplies.archive : s.ops.supplies.restore}</button>
        </div>
      )}
    </div>
  );
}

function MinInput({ id, value, onCommit }: { id: string; value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => { const v = Number(draft); if (draft.trim() === "" || !Number.isFinite(v) || v < 0) setDraft(String(value)); else if (v !== value) onCommit(v); };
  return <input id={id} type="number" min={0} step="any" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} className="field num w-24" />;
}

function Orders({ orders, onReload }: { orders: SupplyOrder[]; onReload: () => Promise<void> }) {
  const { s, role, user, toast } = useStore();
  const { confirm } = useConfirm();
  const manager = canOps(role, "orderManage");
  const step = async (o: SupplyOrder) => {
    const r = await send(`/api/ops/supply-orders/${o.id}`, "PATCH", { status: nextStatus(o.status) });
    if (!r.ok) toast(r.error || s.ops.failed);
    await onReload();
  };
  const cancel = async (o: SupplyOrder) => {
    if (!(await confirm(s.ops.supplies.cancelConfirm))) return;
    const r = await send(`/api/ops/supply-orders/${o.id}`, "DELETE");
    if (!r.ok) toast(r.error || s.ops.failed);
    await onReload();
  };
  const tone = { requested: "info", ordered: "warn", received: "ok" } as const;
  return (
    <section className="card space-y-2 p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted"><Truck className="h-4 w-4" aria-hidden="true" />{s.ops.supplies.orders}</h2>
      {!orders.length && <p className="text-sm text-muted">{s.ops.supplies.noOrders}</p>}
      {orders.map((o) => (
        <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
          <div className="text-sm">
            <span className="font-bold">{o.supplyName}</span> <span className="num">{o.qty} {o.unit}</span>
            <span className="text-xs text-muted"> · {o.requestedByName} · <span className="num">{siteTime(o.createdAt, "date")}</span></span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={tone[o.status]}>{s.ops.supplies.flow[o.status]}</Pill>
            {manager && o.status === "requested" && <button type="button" onClick={() => void step(o)} className="btn btn-outline">{s.ops.supplies.markOrdered}</button>}
            {manager && o.status === "ordered" && <button type="button" onClick={() => void step(o)} className="btn btn-primary">{s.ops.supplies.markReceived}</button>}
            {o.status === "requested" && (manager || (user != null && o.requestedById === user.id)) && <button type="button" onClick={() => void cancel(o)} className="btn btn-outline">{s.ops.supplies.cancel}</button>}
          </div>
        </div>
      ))}
    </section>
  );
}
