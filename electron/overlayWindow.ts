import { BrowserWindow, globalShortcut, screen } from "electron";
import type { DesktopSettings } from "./desktopSettings";
import { createMainLogger } from "./log";
import { boundsAt, clampSize, OVERLAY_COMMANDS, spotOf, type OverlayCall, type OverlayCommand, type OverlaySpot, type OverlayView, type Size } from "./overlay";

const log = createMainLogger("overlay");

/**
 * On Linux a window either answers to the window manager, and so can take the keyboard, or lies above everything,
 * full-screen games included. That is decided when it is made, so the controls are a window of their own there.
 */
const FIXED_FOCUS = process.platform === "linux";
/** Games put themselves on top as they start, so the overlay asks again this often while it shows. */
const RAISE_EVERY_MS = 3_000;

/** The settings that hold a shortcut. */
export type ShortcutSetting = "shortcutMute" | "shortcutDeafen" | "shortcutOverlay";
const SHORTCUTS: readonly ShortcutSetting[] = ["shortcutMute", "shortcutDeafen", "shortcutOverlay"];

export interface OverlayDeps {
  preload: string;
  url: string;
  settings: () => DesktopSettings;
  mainWindow: () => BrowserWindow | null;
  spot: { read: () => OverlaySpot; write: (spot: OverlaySpot) => void };
  /** Hands a command to the page that holds the call. */
  command: (command: OverlayCommand) => void;
}

/**
 * The call on top of other programs: a small see-through window over the game, there while someone is in a voice
 * channel and Pufferblow itself is not in front. The mouse goes straight through it until its shortcut opens the
 * controls. It is an ordinary window, so a game in exclusive full screen covers it; the shortcuts still work there.
 */
export class VoiceOverlay {
  private window: BrowserWindow | null = null;
  private call: OverlayCall | null = null;
  private controls = false;
  /** Put away with its Hide button, until its shortcut or the next call. */
  private hidden = false;
  /** What the page last asked for; null until it has drawn something. */
  private size: Size | null = null;
  private spot: OverlaySpot;
  private raiseTimer: NodeJS.Timeout | undefined;
  /** Shortcuts let go while the settings record a new one, which would otherwise never reach the page. */
  private paused = false;
  private registered = "";

  constructor(private readonly deps: OverlayDeps) {
    this.spot = deps.spot.read();
  }

  /** What the page says about its call; null when there is none. */
  setCall(call: OverlayCall | null): void {
    const main = this.deps.mainWindow();
    // Chromium slows the timers of a window that is covered, and one of them notices when you are talking.
    if (main && !main.isDestroyed() && (call === null) !== (this.call === null)) main.webContents.setBackgroundThrottling(call === null);
    this.call = call;
    if (!call) this.hidden = false;
    this.refresh();
  }

  /** Brings the window and the shortcuts in line with the call, the settings and which window is in front. */
  refresh(): void {
    this.applyShortcuts();
    if (!this.call || !this.deps.settings().overlay) return this.close();
    if (!this.window) {
      this.open();
      log.info("opened");
    }
    this.send();
    this.applyVisibility();
  }

  view(): OverlayView {
    const { overlayOnlySpeaking, shortcutOverlay } = this.deps.settings();
    return { call: this.call, controls: this.controls, onlySpeaking: overlayOnlySpeaking, onRight: this.spot.x > 0.5, shortcut: shortcutOverlay };
  }

  /** The page measured what it drew. */
  resize(width: unknown, height: unknown): void {
    if (!this.window) return;
    // Dragged since it was last placed: grow from where it is now.
    if (this.controls) this.keepSpot();
    this.size = clampSize(width, height, this.display().workArea);
    this.place();
    this.applyVisibility();
  }

  run(command: unknown): void {
    if (command === "close") this.setControls(false);
    else if (command === "hide") {
      this.hidden = true;
      this.setControls(false);
    } else if (OVERLAY_COMMANDS.includes(command as OverlayCommand)) this.deps.command(command as OverlayCommand);
  }

  pauseShortcuts(paused: boolean): void {
    this.paused = paused;
    this.applyShortcuts();
  }

  /** The shortcuts another program holds, so pressing them does nothing here. */
  refusedShortcuts(): ShortcutSetting[] {
    const settings = this.deps.settings();
    return SHORTCUTS.filter((name) => {
      const keys = settings[name];
      if (!keys || globalShortcut.isRegistered(keys)) return false;
      const free = globalShortcut.register(keys, () => undefined);
      if (free) globalShortcut.unregister(keys);
      return !free;
    });
  }

  // ─── Shortcuts ────────────────────────────────────────────────

  /** Held only during a call: at any other time the keys belong to the other programs. */
  private applyShortcuts(): void {
    const settings = this.deps.settings();
    const actions: [string, () => void][] =
      this.call && !this.paused
        ? [
            [settings.shortcutMute, () => this.deps.command("mute")],
            [settings.shortcutDeafen, () => this.deps.command("deafen")],
            [settings.overlay ? settings.shortcutOverlay : "", () => this.toggleControls()],
          ]
        : [];
    const wanted = actions.map(([keys]) => keys).join(" ");
    if (wanted === this.registered) return;
    globalShortcut.unregisterAll();
    this.registered = wanted;
    for (const [keys, action] of actions) {
      if (keys && !globalShortcut.register(keys, action)) log.warn(`another program holds the shortcut ${keys}`);
    }
  }

  private toggleControls(): void {
    // With Pufferblow in front its own window has all of this.
    if (this.deps.mainWindow()?.isFocused()) return;
    this.hidden = false;
    this.setControls(!this.controls);
  }

  // ─── Window ───────────────────────────────────────────────────

  private open(): void {
    const window = new BrowserWindow({
      width: 1,
      height: 1,
      show: false,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: this.controls,
      title: "Pufferblow voice overlay",
      // On macOS only a panel may sit over another app's full-screen space.
      ...(process.platform === "darwin" ? { type: "panel" } : {}),
      webPreferences: { preload: this.deps.preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    this.window = window;
    window.setAlwaysOnTop(true, "screen-saver");
    if (process.platform === "darwin") window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    window.setIgnoreMouseEvents(!this.controls);
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    // A click on the game, or switching away, puts the controls back to only showing.
    window.on("blur", () => {
      if (this.window === window) this.setControls(false);
    });
    window.on("closed", () => {
      if (this.window !== window) return;
      this.controls = false;
      this.forget();
    });
    void window.loadURL(this.deps.url).catch((error: unknown) => log.error("the overlay didn't load", error));
  }

  close(): void {
    const { window } = this;
    if (!window) return;
    if (this.controls) this.keepSpot();
    this.controls = false;
    this.forget();
    window.destroy();
    log.info("closed");
  }

  private forget(): void {
    this.window = null;
    this.size = null;
    clearInterval(this.raiseTimer);
  }

  private send(): void {
    this.window?.webContents.send("overlay:view", this.view());
  }

  private setControls(open: boolean): void {
    const { window } = this;
    if (!window || this.controls === open) return this.applyVisibility();
    if (!open) this.keepSpot();
    this.controls = open;
    if (FIXED_FOCUS) {
      this.forget();
      window.destroy();
      return this.open();
    }
    window.setIgnoreMouseEvents(!open);
    if (open) {
      window.setFocusable(true);
      // On Windows a window that can take the focus gets a taskbar button again.
      window.setSkipTaskbar(true);
      this.applyVisibility();
      window.focus();
    } else {
      // Going away for a moment hands the keyboard back to the game.
      if (window.isFocused()) window.hide();
      window.setFocusable(false);
      this.applyVisibility();
    }
    this.send();
  }

  private applyVisibility(): void {
    const { window } = this;
    if (!window || !this.size) return;
    const shown = this.controls || (!this.hidden && !this.deps.mainWindow()?.isFocused());
    if (!shown) {
      clearInterval(this.raiseTimer);
      return window.hide();
    }
    if (window.isVisible()) return;
    this.place();
    if (this.controls) window.show();
    else window.showInactive();
    window.moveTop();
    clearInterval(this.raiseTimer);
    this.raiseTimer = setInterval(() => window.moveTop(), RAISE_EVERY_MS);
  }

  private display(): Electron.Display {
    return screen.getAllDisplays().find((d) => d.id === this.spot.display) ?? screen.getPrimaryDisplay();
  }

  private place(): void {
    if (this.window && this.size) this.window.setBounds(boundsAt(this.spot, this.size, this.display().workArea));
  }

  /** Remembers where the overlay was dragged to. */
  private keepSpot(): void {
    if (!this.window || !this.size) return;
    const bounds = this.window.getBounds();
    const placed = boundsAt(this.spot, this.size, this.display().workArea);
    if (bounds.x === placed.x && bounds.y === placed.y) return;
    const display = screen.getDisplayMatching(bounds);
    this.spot = { ...spotOf(bounds, display.workArea), display: display.id };
    this.deps.spot.write(this.spot);
  }
}
