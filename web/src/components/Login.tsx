import { useEffect, useState } from "react";
import { api, ApiError, setLocked } from "@/lib/api";
import { canAutofill, canUsePasskeys, logIn } from "@/lib/passkey";
import { sync } from "@/lib/store";
import { Monogram } from "./icons";
import { Button, Field, inputCls } from "./ui";
import { tx } from "@/lib/i18n";

/** The server's challenges last 5 minutes and this screen can stay open for days. */
const RENEW_MS = 240_000;

const enter = () => {
  setLocked(false);
  void sync();
};
const text = (e: unknown) => (e instanceof Error ? e.message : "Error");

export function Login() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  // Passkeys also show up in the password field's autofill. Only one request can be open, so this one
  // stops while the button's is (busy).
  useEffect(() => {
    if (busy) return;
    const stop = new AbortController();
    const since = Date.now();
    // Looks at the clock because timers stand still while the computer sleeps.
    const timer = setInterval(() => Date.now() - since > RENEW_MS && setRound((r) => r + 1), 10_000);
    void canAutofill()
      .then((can) => can && !stop.signal.aborted && logIn("conditional", stop.signal))
      .then(
        (ok) => ok && enter(),
        (e) => {
          // Only a rejected passkey is news, and worth offering again at once. Anything else (no connection, a
          // server restarting) happened before anyone asked for something, and waits for the next round.
          if (stop.signal.aborted || !(e instanceof ApiError) || e.status !== 401) return;
          setError(text(e));
          setRound((r) => r + 1);
        },
      );
    return () => {
      stop.abort();
      clearInterval(timer);
    };
  }, [busy, round]);

  const attempt = async (how: () => Promise<boolean>) => {
    setBusy(true);
    setError("");
    try {
      if (await how()) enter();
    } catch (e) {
      setError(text(e));
    }
    setBusy(false);
  };

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <form
        className="w-full max-w-xs space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void attempt(() => api("/api/login", { password }).then(() => true));
        }}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-logo text-on-logo">
          <Monogram size={31} />
        </span>
        <h1 className="text-xl font-medium tracking-tight">Personal OS</h1>
        {/* Lets the password manager save the entry. */}
        <input type="text" name="username" autoComplete="username" value="personal-os" readOnly hidden />
        <Field label={tx("Contraseña")}>
          <input className={inputCls} type="password" name="password" autoComplete="current-password webauthn" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && (
          <p role="alert" className="text-xs text-down">
            {error}
          </p>
        )}
        <div className="space-y-2">
          <Button type="submit" className="w-full pointer-coarse:min-h-11" disabled={busy || !password}>
            {tx("Entrar")}
          </Button>
          {canUsePasskeys && (
            <Button type="button" variant="ghost" className="w-full pointer-coarse:min-h-11" disabled={busy} onClick={() => void attempt(() => logIn("optional", new AbortController().signal))}>
              {tx("Entrar con llave de acceso")}
            </Button>
          )}
        </div>
      </form>
    </main>
  );
}
