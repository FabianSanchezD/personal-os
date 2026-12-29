import { useEffect, useRef, useState } from "react";
import { Page } from "@/components/kit";
import { toast } from "@/components/Toast";
import { api } from "@/lib/api";
import { Account } from "@/components/settings/Account";
import { Calendars } from "@/components/settings/Calendars";
import { NotifyChoices, ThisDevice } from "@/components/settings/Notifications";
import { Group, message } from "@/components/settings/parts";
import { Button, inputCls, Segmented } from "@/components/ui";
import { session } from "@/lib/session";
import { lang, setLang, tx, type Lang } from "@/lib/i18n";
import { sync, upsert, useItem, useSync } from "@/lib/store";
import { setTheme, useTheme, type Theme } from "@/lib/theme";

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: tx("Sistema") },
  { value: "light", label: tx("Claro") },
  { value: "dark", label: tx("Oscuro") },
];

const LANGS: { value: Lang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
];

const SYNC = {
  loading: tx("Conectando con el servidor."),
  offline: tx("Sin conexión. Los cambios se guardan aquí y se envían al volver."),
  pending: tx("Enviando cambios."),
  ok: tx("Todo está sincronizado."),
};

export function Settings() {
  const theme = useTheme();
  const state = useSync();
  const [cloud, setCloud] = useState<boolean>();
  useEffect(() => {
    void session.then((s) => setCloud(s.cloud));
  }, []);

  return (
    <Page title={tx("Ajustes")}>
      <div>
        <Group title={tx("Nombre")} about={tx("Aparece en el saludo y en el menú.")}>
          <NameField />
        </Group>
        <Group title={tx("Idioma")} about={tx("Se guarda en este dispositivo.")}>
          <div className="max-w-xs pointer-coarse:[&_button]:min-h-11">
            <Segmented value={lang} options={LANGS} onChange={setLang} />
          </div>
        </Group>
        <Group title={tx("Apariencia")} about={tx("Se guarda en este dispositivo.")}>
          <div className="max-w-xs pointer-coarse:[&_button]:min-h-11">
            <Segmented value={theme} options={THEMES} onChange={setTheme} />
          </div>
        </Group>
        <Group title="Google Calendar" about={tx("Solo lectura. Los cambios que hagas en Google tardan unos minutos en llegar.")}>
          <Calendars />
        </Group>
        <Group title={tx("Notificaciones")} about={tx("Lo que elijas aplica a todos tus dispositivos. Cada uno se activa por separado.")}>
          <NotifyChoices />
          <div className="mt-4">{cloud !== undefined && <ThisDevice cloud={cloud} />}</div>
        </Group>
        {cloud && (
          <Group title={tx("Cuenta")}>
            <Account />
          </Group>
        )}
        <Group title={tx("Datos")} about={tx("La copia es un archivo SQLite con todo: tareas, hábitos, entrenos y portafolio.")}>
          <div className="flex flex-wrap items-center gap-2">
            <a href="/api/backup" download className="flex items-center rounded-lg border border-line px-3 py-2 text-xs font-medium text-muted hover:border-line-strong hover:text-fg pointer-coarse:min-h-11">
              {tx("Descargar copia")}
            </a>
            <Restore />
            <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => void sync()}>
              {tx("Sincronizar ahora")}
            </Button>
          </div>
          <p role="status" className="mt-3 text-xs text-muted">
            {SYNC[state]}
          </p>
        </Group>
      </div>
    </Page>
  );
}

function NameField() {
  const name = useItem("prefs", "prefs")?.name ?? "Fabian";
  return (
    <input
      key={name}
      defaultValue={name}
      aria-label={tx("Nombre")}
      autoComplete="given-name"
      maxLength={40}
      onBlur={(e) => {
        const next = e.target.value.trim();
        if (next && next !== name) upsert("prefs", "prefs", { name: next });
        else e.target.value = name;
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={`${inputCls} max-w-xs pointer-coarse:h-11`}
    />
  );
}

function Restore() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => input.current?.click()}>
        {tx("Restaurar copia")}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".db"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file || !confirm(tx("¿Reemplazar todos tus datos con \"{0}\"? Lo actual queda guardado en el servidor.", file.name))) return;
          try {
            await api("/api/restore", undefined, { method: "POST", body: file });
            await sync();
            toast(tx("Copia restaurada"));
          } catch (err) {
            toast(message(err));
          }
        }}
      />
    </>
  );
}
