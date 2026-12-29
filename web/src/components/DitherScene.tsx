import { useEffect, useRef } from "react";
import { play } from "@/lib/dots";
import { useLook } from "@/lib/theme";
import { load, paint, type Subject } from "./home/scene";

/** A dotted picture. It only shimmers a little: nothing in it can be clicked. */
export function DitherScene({ subject, className = "" }: { subject: Subject; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const look = useLook();
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    load(subject).then(
      (image) => {
        if (!gone) stop = play(ref.current!, (width, height) => paint(width, height, subject, image));
      },
      // Without the picture the banner stays empty.
      () => {},
    );
    return () => {
      gone = true;
      stop?.();
    };
  }, [look, subject]);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className}`} />;
}
