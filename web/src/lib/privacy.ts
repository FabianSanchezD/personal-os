import { useSyncExternalStore } from "react";

const KEY = "pt:hide-money";
const listeners = new Set<() => void>();
let hidden = false;
try {
  hidden = localStorage.getItem(KEY) === "1";
} catch {}

/** Whether amounts are masked. The money formatters in ui.tsx read this on every render. */
export const moneyHidden = () => hidden;

export function toggleMoney() {
  hidden = !hidden;
  try {
    localStorage.setItem(KEY, hidden ? "1" : "0");
  } catch {}
  listeners.forEach((l) => l());
}

/** Re-renders the caller, and so everything below it, when amounts are hidden or shown. */
export function useMoneyHidden() {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, moneyHidden);
}
