import { isShortcut } from "./shortcuts";

/** What the desktop app remembers about itself, kept in the user's data folder next to the session vault. */
export interface DesktopSettings {
  /** The close button hides the window to the tray instead of quitting, as Discord does. */
  closeToTray: boolean;
  /** Start Pufferblow when the person signs in to their computer. */
  openAtLogin: boolean;
  /** Also log every request and live update, not only what went wrong and what the app did. */
  detailedLogs: boolean;
  /** Show who is in the voice channel on top of other programs, such as a game. */
  overlay: boolean;
  /** Leave everyone who is quiet out of the overlay. */
  overlayOnlySpeaking: boolean;
  /** Shortcuts that work in any program during a call (see `shortcuts.ts`); empty is off. */
  shortcutMute: string;
  shortcutDeafen: string;
  shortcutOverlay: string;
}

export const DEFAULT_SETTINGS: DesktopSettings = {
  closeToTray: true,
  openAtLogin: false,
  detailedLogs: false,
  overlay: true,
  overlayOnlySpeaking: false,
  shortcutMute: "CommandOrControl+Shift+M",
  shortcutDeafen: "CommandOrControl+Shift+D",
  shortcutOverlay: "CommandOrControl+Shift+O",
};

/** The entries of `value` that are settings of the right type. */
function knownSettings(value: unknown): Partial<DesktopSettings> {
  if (!value || typeof value !== "object") return {};
  const known = Object.entries(DEFAULT_SETTINGS).flatMap(([key, initial]) => {
    const entry = (value as Record<string, unknown>)[key];
    if (typeof entry !== typeof initial || (typeof entry === "string" && !isShortcut(entry))) return [];
    return [[key, entry]];
  });
  return Object.fromEntries(known) as Partial<DesktopSettings>;
}

/** Reads a settings file, falling back to the defaults for anything missing, unreadable or of the wrong type. */
export function parseSettings(raw: string | null): DesktopSettings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const value: unknown = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...knownSettings(value) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export interface SettingsIo {
  read: () => string | null;
  write: (text: string) => void;
}

export class DesktopSettingsStore {
  private current: DesktopSettings;

  constructor(private readonly io: SettingsIo) {
    this.current = parseSettings(io.read());
  }

  get(): DesktopSettings {
    return { ...this.current };
  }

  /** Applies a change from the page, ignoring anything that is not a known setting of the right type. */
  set(patch: unknown): DesktopSettings {
    const change = knownSettings(patch);
    if (Object.keys(change).length > 0) {
      this.current = { ...this.current, ...change };
      try {
        this.io.write(JSON.stringify(this.current));
      } catch {
        // The choice still holds for this run; it just will not survive a restart.
      }
    }
    return this.get();
  }
}
