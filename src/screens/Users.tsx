import { KeyRound, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, type Account } from "../data/repository";
import { useStore } from "../store";
import type { Role } from "../types";

export function Users() {
  const { s, user: me, toast } = useStore();
  const [users, setUsers] = useState<Account[]>([]);
  const [form, setForm] = useState({ username: "", name: "", role: "shift" as Role, password: "" });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const r = await api<{ users: Account[] }>("/api/users");
    if (r.kind === "reply" && r.ok) setUsers(r.body.users);
  }, []);
  useEffect(() => { void load(); }, [load]);

  // The server's message is in English; it is shown as is so the reason is not lost.
  const run = async (path: string, method: string, body: unknown, done: string) => {
    const r = await api(path, method, body);
    if (r.kind === "reply" && r.ok) { setError(""); toast(done); await load(); return true; }
    setError(r.kind === "reply" && r.body.error ? r.body.error : s.users.failed);
    return false;
  };

  const add = async () => {
    if (await run("/api/users", "POST", form, s.users.added.replace("{name}", form.name))) {
      setForm({ username: "", name: "", role: "shift", password: "" });
    }
  };
  const resetPassword = (u: Account) => {
    const password = window.prompt(`${s.users.resetPassword} — ${u.name} (${s.users.passwordHint})`);
    if (password) void run(`/api/users/${u.id}`, "PATCH", { password }, s.users.resetDone.replace("{name}", u.name));
  };
  const remove = (u: Account) => {
    if (window.confirm(s.users.removeConfirm.replace("{name}", u.name))) {
      void run(`/api/users/${u.id}`, "DELETE", undefined, s.users.removed.replace("{name}", u.name));
    }
  };
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const valid = /^[a-z0-9._-]{3,32}$/i.test(form.username) && form.name.trim() !== "" && form.password.length >= 8;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{s.users.hint}</p>
      <form className="card grid items-end gap-3 p-5 sm:grid-cols-5" onSubmit={(e) => { e.preventDefault(); if (valid) void add(); }}>
        <div>
          <label className="label" htmlFor="us-name">{s.users.name}</label>
          <input id="us-name" value={form.name} onChange={set("name")} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="us-user">{s.users.username}</label>
          <input id="us-user" autoCapitalize="none" value={form.username} onChange={set("username")} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="us-role">{s.users.role}</label>
          <select id="us-role" value={form.role} onChange={set("role")} className="field">
            <option value="shift">{s.shiftLead}</option>
            <option value="manager">{s.manager}</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="us-pass">{s.users.password}</label>
          <input id="us-pass" type="password" autoComplete="new-password" placeholder={s.users.passwordHint}
            value={form.password} onChange={set("password")} className="field" />
        </div>
        <button type="submit" disabled={!valid} className="btn btn-primary">{s.users.add}</button>
      </form>
      {error && <div role="alert" className="rounded-xl bg-critbg p-3 text-sm font-bold text-crit">{error}</div>}
      <div className="card overflow-x-auto p-5">
        <h3 className="mb-3 font-bold">{s.users.title}</h3>
        <table className="stack w-full border-collapse sm:min-w-[480px]">
          <thead>
            <tr>{[s.users.name, s.users.username, s.users.role, ""].map((h, i) => <th key={i} className="th">{h}</th>)}</tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-line">
                <td data-label={s.users.name} className="td font-bold">{u.name} {u.id === me?.id && <span className="text-muted">{s.users.you}</span>}</td>
                <td data-label={s.users.username} className="td num">{u.username}</td>
                <td data-label={s.users.role} className="td">{u.role === "manager" ? s.manager : s.shiftLead}</td>
                <td className="td">
                  <div className="flex gap-2">
                    <button type="button" onClick={() => resetPassword(u)} className="btn btn-outline" aria-label={`${s.users.resetPassword}: ${u.name}`}>
                      <KeyRound className="h-4 w-4" />
                    </button>
                    {u.id !== me?.id && (
                      <button type="button" onClick={() => remove(u)} className="btn btn-outline" aria-label={`${s.users.remove}: ${u.name}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
