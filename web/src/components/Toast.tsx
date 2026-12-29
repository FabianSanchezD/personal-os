import { tx } from "@/lib/i18n";
import { useSyncExternalStore } from "react";

type Message = { text: string; undo?: () => void };
let current: Message | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function show(m: Message | null) {
  current = m;
  listeners.forEach((l) => l());
}

/** Short message (at the top on the phone, where it covers no sheet or tab), with "Deshacer" when an undo function is given. */
export function toast(text: string, undo?: () => unknown) {
  clearTimeout(timer);
  show({ text, undo: undo && (() => void undo()) });
  timer = setTimeout(show, undo ? 6000 : 3000, null);
}

export function Toasts() {
  const m = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-[60] flex justify-center px-4 md:top-auto md:bottom-6">
      {m && (
        <div className="pointer-events-auto flex items-center gap-4 rounded-xl bg-fg px-4 py-2.5 text-sm text-bg shadow-lg">
          {m.text}
          {m.undo && (
            <button
              className="-my-2 py-2 font-medium underline underline-offset-4"
              onClick={() => {
                m.undo!();
                show(null);
              }}
            >
              {tx("Deshacer")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
