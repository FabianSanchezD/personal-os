import { useEffect, useRef } from "react";
import { play } from "@/lib/dots";
import { useNow } from "@/lib/now";
import { useDark } from "@/lib/theme";
import { paint, readTones } from "./home/scene";

/** The stock exchange by the same lake as the garden, at the same hour. Its parent is the area that reacts to the pointer. */
export function DitherScene({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hour = new Date(useNow()).getHours();
  const dark = useDark();
  useEffect(() => play(ref.current!, (width, height) => paint(width, height, hour, "exchange", readTones(dark).tones)), [hour, dark]);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className}`} />;
}
