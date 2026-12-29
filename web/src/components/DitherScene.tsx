import { useEffect, useRef } from "react";
import { play } from "@/lib/dots";
import { useNow } from "@/lib/now";
import { useLook } from "@/lib/theme";
import { paint, readTones, type Subject } from "./home/scene";

/** A dotted picture at the hour it is now. It only moves a little: nothing in it can be clicked. */
export function DitherScene({ subject, className = "" }: { subject: Subject; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hour = new Date(useNow()).getHours();
  const look = useLook();
  useEffect(() => play(ref.current!, (width, height) => paint(width, height, hour, subject, readTones())), [hour, look, subject]);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className}`} />;
}
