import { useEffect, useRef, useState } from "react";
import { Button } from "@pufferblow/spines";
import { shortcutFrom, shortcutText } from "../../../electron/shortcuts";

interface ShortcutFieldProps {
  label: string;
  hint: string;
  value: string;
  /** Why the current shortcut doesn't work, if it doesn't. */
  problem?: string;
  /** Saves a new shortcut (empty for none), or says why it can't be used. */
  onChange: (shortcut: string) => string | undefined;
}

/** One shortcut: press Change, then the keys. Escape keeps the old one. */
export function ShortcutField({ label, hint, value, problem, onChange }: ShortcutFieldProps) {
  const platform = window.electron?.platform ?? "";
  const [recording, setRecording] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const change = useRef(onChange);
  change.current = onChange;

  useEffect(() => {
    if (!recording) return;
    window.electron?.voice.pauseShortcuts(true);
    const onKey = (event: KeyboardEvent) => {
      // Nothing else on the page may act on these keys, Escape included.
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === "Escape") return setRecording(false);
      const shortcut = shortcutFrom(event, platform);
      if (shortcut) {
        setRefusal(change.current(shortcut));
        setRecording(false);
      } else if (!["Control", "Shift", "Alt", "Meta"].includes(event.key)) {
        setRefusal(`Hold ${platform === "darwin" ? "⌘ or ⌥" : "Ctrl or Alt"} with a letter or number, or use a function key.`);
      }
    };
    const stop = () => setRecording(false);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", stop);
      window.electron?.voice.pauseShortcuts(false);
    };
  }, [recording, platform]);

  const message = refusal ?? problem;
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-sm font-medium text-text">{label}</p>
        <p className="m-0 mt-0.5 text-sm text-text-tertiary">{hint}</p>
        {message && (
          <p role="alert" className="m-0 mt-0.5 text-sm text-error-text">
            {message}
          </p>
        )}
      </div>
      <span role="status" className={`shrink-0 text-sm ${recording || !value ? "text-text-tertiary" : "font-medium text-text"}`}>
        {recording ? "Press the keys…" : value ? shortcutText(value, platform) : "Off"}
      </span>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          setRefusal(undefined);
          setRecording((now) => !now);
        }}
      >
        {recording ? "Cancel" : "Change"}
      </Button>
      {value && !recording && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setRefusal(undefined);
            onChange("");
          }}
        >
          Turn off
        </Button>
      )}
    </div>
  );
}
