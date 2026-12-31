/** What the desktop app remembers about itself, kept in the user's data folder next to the session vault. */
export interface DesktopSettings {
  /** The close button hides the window to the tray instead of quitting, as Discord does. */
  closeToTray: boolean;
  /** Start Pufferblow when the person signs in to their computer. */
  openAtLogin: boolean;
  /** Also log every request and live update, not only what went wrong and what the app did. */
  detailedLogs: boolean;
}

export const DEFAULT_SETTINGS: DesktopSettings = { closeToTray: true, openAtLogin: false, detailedLogs: false };

/** The entries of `value` that are settings of the right type. */
function knownSettings(value: unknown): Partial<DesktopSettings> {
  const known: Partial<DesktopSettings> = {};
  if (!value || typeof value !== "object") return known;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof DesktopSettings)[]) {
    const entry = (value as Partial<Record<keyof DesktopSettings, unknown>>)[key];
    if (typeof entry === "boolean") known[key] = entry;
  }
  return known;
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
