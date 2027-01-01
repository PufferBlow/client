import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { OverlayView } from "../../electron/overlay";
import { VoiceOverlay } from "./VoiceOverlay";

/** The overlay's window: draws what the desktop app sends it, and tells it how large that came out. */
export function OverlayWindow() {
  const bridge = window.overlay;
  const [view, setView] = useState<OverlayView | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!bridge) return;
    const stop = bridge.onView(setView);
    void bridge.view().then(setView);
    return stop;
  }, [bridge]);

  const drawn = view !== null;
  useLayoutEffect(() => {
    const element = box.current;
    if (!bridge || !element || !drawn) return;
    const observer = new ResizeObserver(() => bridge.resize(element.offsetWidth, element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [bridge, drawn]);

  const controls = view?.controls ?? false;
  useEffect(() => {
    if (!bridge || !controls) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && bridge.run("close");
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bridge, controls]);

  if (!bridge || !view) return null;
  // As wide as what is in it, whatever size the window has right now.
  return (
    <div ref={box} className="w-max">
      <VoiceOverlay view={view} platform={bridge.platform} onRun={bridge.run} />
    </div>
  );
}
