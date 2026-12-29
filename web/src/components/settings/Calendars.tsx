import { useState } from "react";
import { calendarAction, useCalendars, type Calendar } from "@/lib/calendar";
import { useNow } from "@/lib/now";
import { colorVar, type Color } from "@/lib/os";
import { RefreshIcon } from "../icons";
import { ColorPicker } from "../kit";
import { toast } from "../Toast";
import { Button, Field, inputCls, Modal, timeAgo } from "../ui";
import { message } from "./parts";
import { tr, tx } from "@/lib/i18n";

export function Calendars() {
  const list = useCalendars();
  const [open, setOpen] = useState<Calendar | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  useNow(); // keeps "hace 5 min" current

  const refresh = async () => {
    setBusy(true);
    try {
      await calendarAction({ type: "refresh" });
    } catch (e) {
      toast(message(e));
    }
    setBusy(false);
  };

  return (
    <>
      {!list && <p className="text-sm text-muted">{tx("La lista aparece cuando haya conexión con el servidor.")}</p>}
      {list?.length === 0 && <p className="text-sm text-muted">{tx("Aún no hay calendarios. Al agregar uno, sus eventos se ven en Inicio y en el Planner.")}</p>}
      {!!list?.length && (
        <ul className="-mt-2 divide-y divide-line">
          {list.map((c) => (
            <li key={c.id} className="flex min-h-13 items-center gap-3 py-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorVar(c.color) }} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{c.name}</div>
                <div className={`text-xs ${c.error ? "text-down" : "text-muted"}`}>
                  {c.error ? tx("Con error: {0}", tr(c.error)) : c.syncedAt ? tx("Actualizado {0}", timeAgo(c.syncedAt)) : tx("Sin actualizar todavía")}
                </div>
              </div>
              <button onClick={() => setOpen(c)} aria-label={tx("Editar {0}", c.name)} className="-mr-2 rounded-md px-2 py-2 text-xs text-muted hover:text-fg pointer-coarse:py-3.5">
                {tx("Editar")}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex gap-2">
        <Button className="pointer-coarse:min-h-11" onClick={() => setOpen("new")}>
          {tx("Agregar calendario")}
        </Button>
        {!!list?.length && (
          <Button variant="ghost" className="flex items-center gap-1.5 pointer-coarse:min-h-11" onClick={refresh} disabled={busy}>
            <RefreshIcon size={14} />
            {busy ? tx("Actualizando") : tx("Actualizar")}
          </Button>
        )}
      </div>
      {open && <CalendarModal calendar={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CalendarModal({ calendar, onClose }: { calendar: Calendar | null; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState(calendar?.name ?? "");
  const [color, setColor] = useState<Color>(calendar?.color ?? "blue");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const send = async (body: Parameters<typeof calendarAction>[0], done: string) => {
    setBusy(true);
    setError("");
    try {
      await calendarAction(body);
      toast(done);
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={calendar ? tx("Editar calendario") : tx("Agregar Google Calendar")}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const d = { name: name.trim() || tx("Calendario"), color };
          if (calendar) void send({ type: "update", id: calendar.id, ...d }, tx("Calendario guardado"));
          else void send({ type: "add", url: url.trim(), ...d }, tx("Calendario agregado"));
        }}
      >
        {!calendar && (
          <>
            <ol className="list-decimal space-y-1.5 pl-4 text-sm text-muted marker:text-faint">
              <li>
                {tx("Abre")}{" "}
                <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer" className="text-accent-ink underline underline-offset-2">
                  {tx("Google Calendar en la web")}
                </a>{" "}
                {tx("y entra a Configuración.")}
              </li>
              <li>{tx("A la izquierda, elige el calendario que quieres ver aquí.")}</li>
              <li>{tx("Baja hasta Integrar el calendario.")}</li>
              <li>{tx("Copia la Dirección secreta en formato iCal y pégala abajo.")}</li>
            </ol>
            <Field label={tx("Dirección secreta en formato iCal")}>
              <input
                className={inputCls}
                inputMode="url"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </Field>
            <p className="text-xs leading-relaxed text-muted">{tx("Quien tenga esta dirección puede leer tu calendario. Se guarda solo en tu servidor y no se vuelve a mostrar.")}</p>
          </>
        )}
        <Field label={tx("Nombre")}>
          <input className={inputCls} value={name} placeholder="Personal" maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>
        <ColorPicker value={color} onChange={setColor} />
        {error && (
          <p role="alert" className="text-xs text-down">
            {error}
          </p>
        )}
        {removing ? (
          <div className="border-t border-line pt-4">
            <p className="text-sm">{tx("¿Quitar este calendario? Para volver a verlo tendrás que pegar otra vez su dirección.")}</p>
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setRemoving(false)}>
                {tx("Conservar")}
              </Button>
              <Button type="button" variant="danger" className="pointer-coarse:min-h-11" disabled={busy} onClick={() => void send({ type: "remove", id: calendar!.id }, tx("Calendario quitado"))}>
                {tx("Quitar")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-between gap-2">
            {calendar && (
              <Button type="button" variant="danger" className="pointer-coarse:min-h-11" onClick={() => setRemoving(true)}>
                {tx("Quitar")}
              </Button>
            )}
            <Button type="submit" className="ml-auto pointer-coarse:min-h-11" disabled={busy || (!calendar && !url.trim())}>
              {calendar ? tx("Guardar") : busy ? tx("Comprobando") : tx("Agregar")}
            </Button>
          </div>
        )}
      </form>
    </Modal>
  );
}
