import { useState } from "react";
import { api } from "@/lib/api";
import { wipe } from "@/lib/store";
import { toast } from "../Toast";
import { Button, Field, inputCls, Modal } from "../ui";
import { message } from "./parts";

const MIN = 10;

export function Account() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex gap-2">
      <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setOpen(true)}>
        Cambiar contraseña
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
        Cerrar sesión
      </Button>
      {open && <PasswordModal onClose={() => setOpen(false)} />}
    </div>
  );
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Cambiar contraseña">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api("/api/password", { current, next });
            toast("Contraseña cambiada");
            onClose();
          } catch (err) {
            setError(message(err));
            setBusy(false);
          }
        }}
      >
        <input type="text" name="username" autoComplete="username" value="fabian" readOnly hidden />
        <Field label="Contraseña actual">
          <input className={inputCls} type="password" autoComplete="current-password" autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="Contraseña nueva" hint={`Mínimo ${MIN} caracteres`}>
          <input className={inputCls} type="password" autoComplete="new-password" minLength={MIN} value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <p className="text-xs text-muted">Se cerrará la sesión en tus otros dispositivos.</p>
        {error && (
          <p role="alert" className="text-xs text-down">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full pointer-coarse:min-h-11" disabled={busy || !current || next.length < MIN}>
          Cambiar
        </Button>
      </form>
    </Modal>
  );
}
