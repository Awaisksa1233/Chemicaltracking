import { Languages } from "lucide-react";
import { useState } from "react";
import { useStore } from "../store";

export function Login() {
  const { s, lang, setLang, login } = useStore();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<"wrong" | "locked" | "unavailable" | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy || !username.trim() || !password) return;
    setBusy(true);
    setError(await login(username.trim(), password));
    setBusy(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form className="card w-full max-w-sm space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-crimson text-lg font-black text-white">RW</div>
            <div>
              <div className="font-extrabold">{s.brand}</div>
              <div className="text-xs text-muted">{s.siteName}</div>
            </div>
          </div>
          <button type="button" onClick={() => setLang(lang === "en" ? "ar" : "en")} className="btn btn-outline">
            <Languages className="h-4 w-4" aria-hidden="true" />
            {s.otherLang}
          </button>
        </div>
        <h1 className="text-xl font-extrabold">{s.login.title}</h1>
        <div>
          <label className="label" htmlFor="lg-user">{s.login.username}</label>
          <input id="lg-user" autoFocus autoComplete="username" autoCapitalize="none" value={username}
            onChange={(e) => setUsername(e.target.value)} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="lg-pass">{s.login.password}</label>
          <input id="lg-pass" type="password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} className="field" />
        </div>
        {error && <div role="alert" className="rounded-xl bg-critbg p-3 text-sm font-bold text-crit">{s.login[error]}</div>}
        <button type="submit" disabled={busy || !username.trim() || !password} className="btn btn-primary w-full">{s.login.submit}</button>
      </form>
    </div>
  );
}
