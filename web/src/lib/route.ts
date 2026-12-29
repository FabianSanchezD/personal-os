import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
window.addEventListener("popstate", emit);

/** Current path split by "/": "/tareas/abc" -> ["tareas", "abc"]. */
export function useRoute(): string[] {
  const path = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => location.pathname,
  );
  return path.split("/").filter(Boolean).map(decodeURIComponent);
}

export function go(path: string, replace = false) {
  if (path === location.pathname) return;
  history[replace ? "replaceState" : "pushState"](null, "", path);
  document.getElementById("main")?.scrollTo(0, 0);
  emit();
}
