import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { inMacApp, native } from "@/lib/native";
import type { Prefs } from "@/lib/os";
import { NOTIFY_DEFAULTS } from "@/lib/reminders";
import { upsert, useItem } from "@/lib/store";
import { toast } from "../Toast";
import { Button, inputCls } from "../ui";
import { message, Row, Switch } from "./parts";
import { lang, tx } from "@/lib/i18n";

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
          aria-label={tx("Hora: {0}", label)}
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
      <Row label={tx("Eventos del calendario")}>
        <select aria-label={tx("Aviso antes de un evento")} value={on.events} onChange={(e) => set({ events: Number(e.target.value) })} className={`${inputCls} w-auto! py-1.5! pointer-coarse:h-11`}>
          <option value={0}>{tx("Sin aviso")}</option>
          {minutes.map((m) => (
            <option key={m} value={m}>
              {m === 60 ? tx("1 hora antes") : tx("{0} min antes", m)}
            </option>
          ))}
        </select>
      </Row>
      <Row label={tx("Tareas con hora")} about={tx("A la hora de cada tarea")}>
        <Switch label={tx("Tareas con hora")} on={on.tasks} onChange={(tasks) => set({ tasks })} />
      </Row>
      <Row label={tx("Hábitos")} about={tx("A la hora que elegiste en cada uno")}>
        <Switch label={tx("Hábitos")} on={on.habits} onChange={(habits) => set({ habits })} />
      </Row>
      <Row label={tx("Suscripciones")} about={tx("Antes de cada cobro o fin de prueba")}>
        <select aria-label={tx("Aviso antes de un cobro")} value={on.subs} onChange={(e) => set({ subs: Number(e.target.value) })} className={`${inputCls} w-auto! py-1.5! pointer-coarse:h-11`}>
          <option value={0}>{tx("Sin aviso")}</option>
          {[1, 3, 7].map((d) => (
            <option key={d} value={d}>
              {d === 1 ? tx("1 día antes") : tx("{0} días antes", d)}
            </option>
          ))}
        </select>
      </Row>
      <Row label={tx("Racha en riesgo")} about={tx("Solo si queda algo pendiente")}>
        {hour("streakAt", tx("Racha en riesgo"))}
      </Row>
      <Row label={tx("Resumen de la mañana")} about={tx("Eventos, tareas y hábitos del día")}>
        {hour("morning", tx("Resumen de la mañana"))}
      </Row>
    </div>
  );
}

export function ThisDevice({ cloud }: { cloud: boolean }) {
  if (inMacApp) return <MacPermission />;
  if (!cloud) return <Note>{tx("En esta computadora los avisos llegan por la app de Mac. En el teléfono, por la versión en la nube.")}</Note>;
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  if (ios && !matchMedia("(display-mode: standalone)").matches) {
    return <Note>{tx("En iPhone los avisos solo funcionan con la app instalada. En Safari toca Compartir > Agregar a inicio, ábrela desde ahí y vuelve a esta pantalla.")}</Note>;
  }
  if (!("PushManager" in window) || !("serviceWorker" in navigator) || !("Notification" in window)) return <Note>{tx("Este navegador no admite notificaciones.")}</Note>;
  return <Push />;
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="text-sm leading-relaxed text-muted">{children}</p>;

function MacPermission() {
  const [state, setState] = useState<unknown>();
  if (state === "granted") return <Note>{tx("Las notificaciones están activas en esta Mac.")}</Note>;
  return (
    <>
      <Button className="pointer-coarse:min-h-11" onClick={async () => setState((await native({ type: "notifyPermission" })) ?? "denied")}>
        {tx("Activar en esta Mac")}
      </Button>
      {state === "denied" && <p className="mt-2 text-xs text-muted">{tx("macOS las tiene bloqueadas. Actívalas en Ajustes del Sistema > Notificaciones > Personal OS.")}</p>}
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
      if ((await Notification.requestPermission()) !== "granted") throw new Error(tx("Las notificaciones están bloqueadas para este sitio. Permítelas en los ajustes del navegador."));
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
      await api("/api/push", { test: true, lang });
      toast(tx("Prueba enviada"));
    });

  if (sub === undefined) return null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {sub ? (
          <>
            <span className="mr-2 text-sm">{tx("Activas en este dispositivo")}</span>
            <Button variant="ghost" className="pointer-coarse:min-h-11" disabled={busy} onClick={test}>
              {tx("Enviar prueba")}
            </Button>
            <Button variant="ghost" className="pointer-coarse:min-h-11" disabled={busy} onClick={disable}>
              {tx("Desactivar")}
            </Button>
          </>
        ) : (
          <Button className="pointer-coarse:min-h-11" disabled={busy} onClick={enable}>
            {busy ? tx("Activando") : tx("Activar en este dispositivo")}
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
