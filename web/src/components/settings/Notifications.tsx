import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { inMacApp, native } from "@/lib/native";
import type { Prefs } from "@/lib/os";
import { NOTIFY_DEFAULTS } from "@/lib/reminders";
import { upsert, useItem } from "@/lib/store";
import { toast } from "../Toast";
import { Button, inputCls } from "../ui";
import { message, Row, Switch } from "./parts";

type Notify = NonNullable<Prefs["notify"]>;

export function NotifyChoices() {
  const saved = useItem("prefs", "prefs")?.notify;
  const on = { ...NOTIFY_DEFAULTS, ...saved };
  const set = (d: Notify) => upsert("prefs", "prefs", { notify: { ...saved, ...d } });
  const minutes = [...new Set([5, 10, 15, 30, 60, on.events])].filter(Boolean).sort((a, b) => a - b);

  const hour = (key: "streakAt" | "morning", label: string) => (
    <>
      {on[key] && (
        <input
          type="time"
          aria-label={`Hora: ${label}`}
          defaultValue={on[key]}
          onChange={(e) => e.target.value && set({ [key]: e.target.value })}
          className={`${inputCls} num w-auto! py-1.5! pointer-coarse:h-11`}
        />
      )}
      <Switch label={label} on={!!on[key]} onChange={(v) => set({ [key]: v ? NOTIFY_DEFAULTS[key] : "" })} />
    </>
  );

  return (
    <div className="-mt-2 divide-y divide-line">
      <Row label="Eventos del calendario">
        <select aria-label="Aviso antes de un evento" value={on.events} onChange={(e) => set({ events: Number(e.target.value) })} className={`${inputCls} w-auto! py-1.5! pointer-coarse:h-11`}>
          <option value={0}>Sin aviso</option>
          {minutes.map((m) => (
            <option key={m} value={m}>
              {m === 60 ? "1 hora antes" : `${m} min antes`}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Tareas con hora" about="A la hora de cada tarea">
        <Switch label="Tareas con hora" on={on.tasks} onChange={(tasks) => set({ tasks })} />
      </Row>
      <Row label="Hábitos" about="A la hora que elegiste en cada uno">
        <Switch label="Hábitos" on={on.habits} onChange={(habits) => set({ habits })} />
      </Row>
      <Row label="Racha en riesgo" about="Solo si queda algo pendiente">
        {hour("streakAt", "Racha en riesgo")}
      </Row>
      <Row label="Resumen de la mañana" about="Eventos, tareas y hábitos del día">
        {hour("morning", "Resumen de la mañana")}
      </Row>
    </div>
  );
}

export function ThisDevice({ cloud }: { cloud: boolean }) {
  if (inMacApp) return <MacPermission />;
  if (!cloud) return <Note>En esta computadora los avisos llegan por la app de Mac. En el teléfono, por la versión en la nube.</Note>;
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  if (ios && !matchMedia("(display-mode: standalone)").matches) {
    return <Note>En iPhone los avisos solo funcionan con la app instalada. En Safari toca Compartir &gt; Agregar a inicio, ábrela desde ahí y vuelve a esta pantalla.</Note>;
  }
  if (!("PushManager" in window) || !("serviceWorker" in navigator) || !("Notification" in window)) return <Note>Este navegador no admite notificaciones.</Note>;
  return <Push />;
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="text-sm leading-relaxed text-muted">{children}</p>;

function MacPermission() {
  const [state, setState] = useState<unknown>();
  if (state === "granted") return <Note>Las notificaciones están activas en esta Mac.</Note>;
  return (
    <>
      <Button className="pointer-coarse:min-h-11" onClick={async () => setState((await native({ type: "notifyPermission" })) ?? "denied")}>
        Activar en esta Mac
      </Button>
      {state === "denied" && <p className="mt-2 text-xs text-muted">macOS las tiene bloqueadas. Actívalas en Ajustes del Sistema &gt; Notificaciones &gt; Fabian OS.</p>}
    </>
  );
}

function Push() {
  // undefined while the browser answers.
  const [sub, setSub] = useState<PushSubscription | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    navigator.serviceWorker
      .getRegistration()
      .then((r) => r?.pushManager.getSubscription() ?? null)
      .then(setSub, () => setSub(null));
  }, []);

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await f();
    } catch (e) {
      setError(message(e));
    }
    setBusy(false);
  };

  const enable = () =>
    run(async () => {
      // Asked before anything else: Safari only allows it right after the tap.
      if ((await Notification.requestPermission()) !== "granted") throw new Error("Las notificaciones están bloqueadas para este sitio. Permítelas en los ajustes del navegador.");
      const { pushManager } = await navigator.serviceWorker.ready;
      // One made for another server key would never receive anything.
      await (await pushManager.getSubscription())?.unsubscribe();
      const { key } = await api<{ key: string }>("/api/push");
      const fresh = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      try {
        await api("/api/push", { subscription: fresh.toJSON() });
      } catch (e) {
        await fresh.unsubscribe();
        throw e;
      }
      setSub(fresh);
    });

  const disable = () =>
    run(async () => {
      await api("/api/push", { endpoint: sub!.endpoint, remove: true });
      await sub!.unsubscribe();
      setSub(null);
    });

  const test = () =>
    run(async () => {
      await api("/api/push", { test: true });
      toast("Prueba enviada");
    });

  if (sub === undefined) return null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {sub ? (
          <>
            <span className="mr-2 text-sm">Activas en este dispositivo</span>
            <Button variant="ghost" className="pointer-coarse:min-h-11" disabled={busy} onClick={test}>
              Enviar prueba
            </Button>
            <Button variant="ghost" className="pointer-coarse:min-h-11" disabled={busy} onClick={disable}>
              Desactivar
            </Button>
          </>
        ) : (
          <Button className="pointer-coarse:min-h-11" disabled={busy} onClick={enable}>
            {busy ? "Activando" : "Activar en este dispositivo"}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-down">
          {error}
        </p>
      )}
    </>
  );
}
