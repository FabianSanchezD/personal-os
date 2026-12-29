import { useState } from "react";
import { api, setLocked } from "@/lib/api";
import { sync } from "@/lib/store";
import { Monogram } from "./icons";
import { Button, Field, inputCls } from "./ui";
import { tx } from "@/lib/i18n";

export function Login() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <form
        className="w-full max-w-xs space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api("/api/login", { password });
            setLocked(false);
            void sync();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Error");
          } finally {
            setBusy(false);
          }
        }}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#4a3fe6] text-white">
          <Monogram size={31} />
        </span>
        <h1 className="text-xl font-medium tracking-tight">Personal OS</h1>
        {/* Lets the password manager save the entry. */}
        <input type="text" name="username" autoComplete="username" value="fabian" readOnly hidden />
        <Field label={tx("Contraseña")}>
          <input className={inputCls} type="password" name="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p className="text-xs text-down">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy || !password}>
          {tx("Entrar")}
        </Button>
      </form>
    </main>
  );
}
