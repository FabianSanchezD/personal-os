import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { inline, relDate, ymd } from "@/lib/dates";
import { tx } from "@/lib/i18n";
import { inMacApp } from "@/lib/native";
import { canUsePasskeys, createPasskey, deviceName, removePasskey, type Passkey } from "@/lib/passkey";
import { toast } from "../Toast";
import { Button, Field, inputCls, Modal } from "../ui";
import { message } from "./parts";

const MAX_NAME = 60;
const date = (ms: number) => inline(relDate(ymd(new Date(ms))));

export function Passkeys() {
  // null = the server couldn't be reached.
  const [list, setList] = useState<Passkey[] | null>();
  const [open, setOpen] = useState<Passkey | "new" | null>(null);
  const load = useCallback(() => void api<Passkey[]>("/api/passkeys").then(setList, () => setList(null)), []);
  useEffect(load, [load]);
  const close = () => setOpen(null);

  return (
    <section aria-labelledby="passkeys">
      <h3 id="passkeys" className="text-sm">
        {tx("Llaves de acceso")}
      </h3>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        {tx("Para entrar con tu huella, tu cara o el PIN del dispositivo. Siguen sirviendo si cambias la contraseña.")}
      </p>
      {list === null && <p className="mt-3 text-sm text-muted">{tx("La lista aparece cuando haya conexión con el servidor.")}</p>}
      {!!list?.length && (
        <ul className="mt-2 divide-y divide-line">
          {list.map((k) => (
            <li key={k.id} className="flex min-h-13 items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{k.name}</div>
                <div className="text-xs text-muted">
                  {tx("Creada: {0}", date(k.createdAt))} · {k.usedAt ? tx("Último uso: {0}", date(k.usedAt)) : tx("Sin usar")}
                </div>
              </div>
              <button onClick={() => setOpen(k)} aria-label={tx("Editar {0}", k.name)} className="-mr-2 rounded-md px-2 py-2 text-xs text-muted hover:text-fg pointer-coarse:py-3.5">
                {tx("Editar")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {canUsePasskeys ? (
        <Button variant="ghost" className="mt-3 pointer-coarse:min-h-11" onClick={() => setOpen("new")}>
          {tx("Agregar llave de acceso")}
        </Button>
      ) : (
        <p className="mt-3 text-xs text-muted">{inMacApp ? tx("Se crean desde el navegador o el teléfono.") : tx("Este navegador no admite llaves de acceso.")}</p>
      )}
      {open === "new" && <AddModal onClose={close} onDone={load} />}
      {open && open !== "new" && <EditModal passkey={open} onClose={close} onDone={load} />}
    </section>
  );
}

type ModalProps = { onClose: () => void; onDone: () => void };

const Problem = ({ text }: { text: string }) =>
  text && (
    <p role="alert" className="text-xs text-down">
      {text}
    </p>
  );

function AddModal({ onClose, onDone }: ModalProps) {
  const [name, setName] = useState(deviceName);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={tx("Agregar llave de acceso")}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          setClosed(false);
          try {
            if (await createPasskey(name.trim(), password)) {
              toast(tx("Llave de acceso agregada"));
              onDone();
              return onClose();
            }
            setClosed(true);
          } catch (err) {
            setError(message(err));
          }
          setBusy(false);
        }}
      >
        <Field label={tx("Nombre")}>
          <input className={inputCls} value={name} maxLength={MAX_NAME} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </Field>
        <input type="text" name="username" autoComplete="username" value="personal-os" readOnly hidden />
        <Field label={tx("Contraseña actual")}>
          <input className={inputCls} type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Problem text={error} />
        {closed && (
          <p role="status" className="text-xs text-muted">
            {tx("No se creó ninguna llave de acceso.")}
          </p>
        )}
        <Button type="submit" className="w-full pointer-coarse:min-h-11" disabled={busy || !password || !name.trim()}>
          {tx("Continuar")}
        </Button>
      </form>
    </Modal>
  );
}

function EditModal({ passkey, onClose, onDone }: ModalProps & { passkey: Passkey }) {
  const [name, setName] = useState(passkey.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const run = async (change: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError("");
    try {
      await change();
      toast(done);
      onDone();
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={tx("Editar llave de acceso")}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => api("/api/passkeys", { type: "rename", id: passkey.id, name: name.trim() }), tx("Llave de acceso guardada"));
        }}
      >
        <Field label={tx("Nombre")}>
          <input className={inputCls} value={name} maxLength={MAX_NAME} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Problem text={error} />
        {removing ? (
          <div className="border-t border-line pt-4">
            <p className="text-sm">{tx("¿Eliminar esta llave de acceso? Ya no servirá para entrar. Si perdiste el dispositivo, cambia también la contraseña para cerrar su sesión.")}</p>
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setRemoving(false)}>
                {tx("Conservar")}
              </Button>
              <Button type="button" variant="danger" className="pointer-coarse:min-h-11" disabled={busy} onClick={() => void run(() => removePasskey(passkey.id), tx("Llave de acceso eliminada"))}>
                {tx("Eliminar")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-between gap-2">
            <Button type="button" variant="danger" className="pointer-coarse:min-h-11" onClick={() => setRemoving(true)}>
              {tx("Eliminar")}
            </Button>
            <Button type="submit" className="pointer-coarse:min-h-11" disabled={busy || !name.trim()}>
              {tx("Guardar")}
            </Button>
          </div>
        )}
      </form>
    </Modal>
  );
}
