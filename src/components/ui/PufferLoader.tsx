import { useEffect, useState } from "react";
import { loaderAnimated, loaderStill } from "@pufferblow/spines";

const DELAY_MS = 300;

const prefersStill = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The puffer's "gulp and puff" while a picture or video loads. Only after a moment, so a quick one never flashes it. */
export function PufferLoader({ className = "" }: { className?: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return shown ? <img src={prefersStill() ? loaderStill : loaderAnimated} alt="" draggable={false} className={`size-20 select-none ${className}`} /> : null;
}
