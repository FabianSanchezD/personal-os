import { useEffect, type PointerEvent } from "react";

const HOLD_MS = 250;
const EDGE = 56;
let active = false;

export interface Scroller {
  el: HTMLElement | null;
  /** Space covered by sticky headers or the phone's tab bar. */
  top?: number;
  bottom?: number;
}

interface Drag {
  source: HTMLElement;
  scrollers: () => Scroller[];
  /** Pointer position and the top edge of the dragged copy. Also called while auto-scrolling. */
  move: (x: number, y: number, top: number) => void;
  drop: () => void;
  /** Always the last call, after a drop or a cancel. */
  end: () => void;
}

/** Needed by views with draggable items: a touch that became a drag must not scroll the page. */
export function useDragging() {
  useEffect(() => {
    // Safari only honours it when the listener exists before the touch starts.
    const f = (e: Event) => active && e.preventDefault();
    window.addEventListener("touchmove", f, { passive: false });
    window.addEventListener("contextmenu", f);
    return () => {
      window.removeEventListener("touchmove", f);
      window.removeEventListener("contextmenu", f);
    };
  }, []);
}

/** Call from onPointerDown. The mouse drags after a few pixels; a finger has to hold first, so scrolling still works. */
export function startDrag(e: PointerEvent, o: Drag) {
  if (e.button || !e.isPrimary || active) return;
  const mouse = e.pointerType === "mouse";
  const id = e.pointerId;
  const [x0, y0] = [e.clientX, e.clientY];
  const box = o.source.getBoundingClientRect();
  let [x, y] = [x0, y0];
  let ghost: HTMLElement | undefined;
  let frame = 0;

  const update = () => {
    const top = box.top + y - y0;
    ghost!.style.transform = `translate(${box.left + x - x0}px, ${top}px)`;
    o.move(x, y, top);
  };
  const scroll = () => {
    let moved = false;
    for (const { el, top = 0, bottom = 0 } of o.scrollers()) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const [left, up] = [el.scrollLeft, el.scrollTop];
      el.scrollBy(speed(x, r.left, r.right), speed(y, r.top + top, r.bottom - bottom));
      moved ||= el.scrollLeft !== left || el.scrollTop !== up;
    }
    if (moved) update();
    frame = requestAnimationFrame(scroll);
  };
  const begin = () => {
    active = true;
    ghost = o.source.cloneNode(true) as HTMLElement;
    ghost.inert = true;
    Object.assign(ghost.style, {
      position: "fixed",
      inset: "0 auto auto 0",
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: "0",
      zIndex: "45", // above the tab bar, below the drop indicators
      opacity: "0.92",
      pointerEvents: "none",
      boxShadow: "0 8px 24px rgb(0 0 0 / 0.25)",
    });
    document.body.append(ghost);
    update();
    frame = requestAnimationFrame(scroll);
  };

  const hold = mouse ? undefined : setTimeout(begin, HOLD_MS);
  const finish = (dropped: boolean, released = true) => {
    clearTimeout(hold);
    cancelAnimationFrame(frame);
    listeners.abort();
    if (!ghost) return;
    ghost.remove();
    active = false;
    if (dropped) o.drop();
    o.end();
    swallowClick(released);
  };
  const listeners = new AbortController();
  const opts = { signal: listeners.signal };
  window.addEventListener(
    "pointermove",
    (m) => {
      if (m.pointerId !== id) return;
      [x, y] = [m.clientX, m.clientY];
      if (ghost) return update();
      const far = Math.hypot(x - x0, y - y0);
      if (mouse && far > 4) begin();
      else if (!mouse && far > 10) finish(false);
    },
    opts,
  );
  window.addEventListener("pointerup", (m) => m.pointerId === id && finish(true), opts);
  window.addEventListener("pointercancel", (m) => m.pointerId === id && finish(false), opts);
  window.addEventListener(
    "keydown",
    (k) => {
      if (k.key !== "Escape" || !ghost) return;
      k.stopPropagation();
      finish(false, false);
    },
    { ...opts, capture: true },
  );
}

/** Pixels per frame, faster closer to the edge. Zero outside the area, e.g. over a sticky header. */
function speed(at: number, from: number, to: number) {
  if (at >= from && at < from + EDGE) return -Math.ceil((from + EDGE - at) / 5);
  if (at <= to && at > to - EDGE) return Math.ceil((at - to + EDGE) / 5);
  return 0;
}

/** Releasing over the item also fires a click, which would open it. */
function swallowClick(released: boolean) {
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener("click", stop, true);
  const off = () => setTimeout(() => window.removeEventListener("click", stop, true), 50);
  if (released) off();
  else window.addEventListener("pointerup", off, { once: true });
}
