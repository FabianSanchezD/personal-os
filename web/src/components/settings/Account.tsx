import { useState } from "react";
import { api } from "@/lib/api";
import { wipe } from "@/lib/store";
import { toast } from "../Toast";
import { Button, Field, inputCls, Modal } from "../ui";
import { message } from "./parts";
import { Passkeys } from "./Passkeys";
import { tx } from "@/lib/i18n";

const MIN = 10;

export function Account() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="mb-6 flex flex-wrap gap-2">
        <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setOpen(true)}>
          {tx("Cambiar contraseña")}
        </Button>
        <Button
          variant="ghost"
          className="pointer-coarse:min-h-11"
          onClick={() =>
            api("/api/logout", {})
              .then(wipe)
              .then(
                () => {
                  localStorage.clear();
                  location.href = "/"; // starts over with nothing in memory
                },
                (e) => toast(message(e)),
              )
          }
        >
          {tx("Cerrar sesión")}
        </Button>
      </div>
      <Passkeys />
      {open && <PasswordModal onClose={() => setOpen(false)} />}
    </>
  );
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={tx("Cambiar contraseña")}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api("/api/password", { current, next });
            toast(tx("Contraseña cambiada"));
            onClose();
          } catch (err) {
            setError(message(err));
            setBusy(false);
          }
        }}
      >
        <input type="text" name="username" autoComplete="username" value="personal-os" readOnly hidden />
        <Field label={tx("Contraseña actual")}>
          <input className={inputCls} type="password" autoComplete="current-password" autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label={tx("Contraseña nueva")} hint={tx("Mínimo {0} caracteres", MIN)}>
          <input className={inputCls} type="password" autoComplete="new-password" minLength={MIN} value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <p className="text-xs text-muted">{tx("Se cerrará la sesión en tus otros dispositivos.")}</p>
        {error && (
          <p role="alert" className="text-xs text-down">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full pointer-coarse:min-h-11" disabled={busy || !current || next.length < MIN}>
          {tx("Cambiar")}
        </Button>
      </form>
    </Modal>
  );
}
