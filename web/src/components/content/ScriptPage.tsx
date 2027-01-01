import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { tx } from "@/lib/i18n";
import { continueLine, plainText, toggleLines, toggleMark, type Edit, type Line } from "@/lib/markdown";
import { Segmented } from "../ui";
import { Markdown } from "./Markdown";

type Mode = "write" | "split" | "read";
const wide = window.matchMedia("(width >= 64rem)");

const LINES: { prefix: Line; label: string; sign: ReactNode }[] = [
  { prefix: "## ", label: tx("Encabezado"), sign: <b>H</b> },
  { prefix: "- ", label: tx("Lista"), sign: "•" },
  { prefix: "1. ", label: tx("Lista numerada"), sign: "1." },
  { prefix: "- [ ] ", label: tx("Lista de tareas"), sign: "☐" },
  { prefix: "> ", label: tx("Cita"), sign: "❝" },
];

/** The whole window to write a script in Markdown. Its text and how it is saved belong to Editor. */
export function ScriptPage({
  title,
  script,
  onTitle,
  onScript,
  onClose,
  stage,
  actions,
  details,
  alert,
}: {
  title: string;
  script: string;
  onTitle: (v: string) => void;
  onScript: (v: string) => void;
  onClose: () => void;
  stage: ReactNode;
  actions: ReactNode;
  details: ReactNode;
  alert: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>(wide.matches ? "split" : "write");
  const [isWide, setWide] = useState(wide.matches);
  const area = useRef<HTMLTextAreaElement>(null);
  const shown = !isWide && mode === "split" ? "write" : mode;
  const words = plainText(script).split(" ").filter(Boolean).length;

  useEffect(() => {
    const f = () => setWide(wide.matches);
    wide.addEventListener("change", f);
    return () => wide.removeEventListener("change", f);
  }, []);
  useEffect(() => {
    // The search is on top of this and closes first.
    const f = (e: globalThis.KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !e.isComposing && onClose();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onClose]);

  function apply(edit: Edit | null) {
    const el = area.current;
    if (!el || !edit) return;
    el.focus();
    el.setSelectionRange(edit.from, edit.to);
    // The only way to change a field that Cmd+Z can take back.
    const ok = edit.text ? document.execCommand("insertText", false, edit.text) : edit.from === edit.to || document.execCommand("delete");
    if (!ok) {
      el.setRangeText(edit.text, edit.from, edit.to);
      onScript(el.value);
    }
    el.setSelectionRange(...edit.select);
  }
  const mark = (m: string) => area.current && apply(toggleMark(area.current.value, area.current.selectionStart, area.current.selectionEnd, m));
  const line = (p: Line) => area.current && apply(toggleLines(area.current.value, area.current.selectionStart, area.current.selectionEnd, p));

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (key === "b" || key === "i")) {
      e.preventDefault();
      // Outside the text, Cmd+B is the sidebar.
      e.stopPropagation();
      mark(key === "b" ? "**" : "*");
    } else if (key === "enter" && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      const { value, selectionStart, selectionEnd } = e.currentTarget;
      const edit = selectionStart === selectionEnd ? continueLine(value, selectionStart) : null;
      if (!edit) return;
      e.preventDefault();
      apply(edit);
    }
  }

  const modes: { value: Mode; label: string }[] = [
    { value: "write", label: tx("Escribir") },
    ...(isWide ? [{ value: "split" as const, label: tx("Dividido") }] : []),
    { value: "read", label: tx("Vista previa") },
  ];
  return (
    <div role="dialog" aria-modal aria-label={title || tx("Nuevo guion")} className="mac-inset fixed inset-0 z-50 flex flex-col bg-bg">
      <div className="pt-safe shrink-0 border-b border-line">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 md:px-6">
          <button type="button" onClick={onClose} className="-ml-2 min-h-9 rounded-lg px-2 text-sm text-muted hover:bg-hover hover:text-fg max-md:min-h-11">
            ← {tx("Contenido")}
          </button>
          <div className="w-64 max-md:order-last max-md:w-full">{stage}</div>
          <div className="ml-auto flex items-center gap-2">{actions}</div>
        </div>
      </div>

      <div className="shrink-0 px-4 pt-5 md:px-6">
        <input
          autoFocus={!title}
          value={title}
          onChange={(e) => onTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            area.current?.focus();
          }}
          maxLength={1000}
          aria-label={tx("Título")}
          placeholder={tx("Título")}
          className="w-full bg-transparent text-2xl font-medium tracking-tight placeholder:text-faint focus-visible:outline-none max-md:text-xl!"
        />
        {details}
        {alert}
        <div className="mt-3 flex items-center gap-2 border-b border-line pb-2">
          {shown !== "read" && (
            <div role="toolbar" aria-label={tx("Formato")} className="-ml-2 flex min-w-0 overflow-x-auto [scrollbar-width:none]">
              <Tool label={`${tx("Negrita")} (⌘B)`} sign={<b>B</b>} onClick={() => mark("**")} />
              <Tool label={`${tx("Cursiva")} (⌘I)`} sign={<i>I</i>} onClick={() => mark("*")} />
              {LINES.map((l) => (
                <Tool key={l.prefix} label={l.label} sign={l.sign} onClick={() => line(l.prefix)} />
              ))}
            </div>
          )}
          <span className="num ml-auto shrink-0 text-xs text-faint max-md:hidden">{words === 1 ? tx("1 palabra") : tx("{0} palabras", words)}</span>
          <div className="shrink-0 max-md:ml-auto">
            <Segmented value={shown} options={modes} onChange={setMode} />
          </div>
        </div>
      </div>

      <div className={`grid min-h-0 flex-1 ${shown === "split" ? "grid-cols-2" : ""}`}>
        {/* Only hidden in the preview: taking it out would lose what Cmd+Z can undo. */}
        <textarea
          ref={area}
          autoFocus={!!title}
          value={script}
          onChange={(e) => onScript(e.target.value)}
          onKeyDown={onKeyDown}
          aria-label={tx("Guion")}
          placeholder={tx("Escribe tu guion. Puedes usar Markdown.")}
          className={`${shown === "read" ? "hidden" : ""} h-full w-full resize-none overscroll-contain bg-transparent py-5 font-mono text-sm leading-relaxed placeholder:text-faint focus-visible:outline-none ${shown === "split" ? "px-6" : "px-4 md:px-[max(1.5rem,calc(50%-24rem))]"}`}
        />
        {shown !== "write" && (
          <div className={`min-w-0 overflow-y-auto overscroll-contain py-5 ${shown === "split" ? "border-l border-line px-6" : "px-4 md:px-[max(1.5rem,calc(50%-24rem))]"}`}>
            {script.trim() ? <Markdown text={script} /> : <p className="text-sm text-faint">{tx("Aquí verás el guion con su formato.")}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function Tool({ label, sign, onClick }: { label: string; sign: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      // Keeps the selection of the text.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-sm text-muted hover:bg-hover hover:text-fg max-md:size-11"
    >
      {sign}
    </button>
  );
}
