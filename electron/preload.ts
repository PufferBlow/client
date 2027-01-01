import { contextBridge, ipcRenderer } from "electron";
import type { DesktopSettings } from "./desktopSettings";
import type { OverlayCall, OverlayCommand } from "./overlay";
import type { ShortcutSetting } from "./overlayWindow";
import type { RefreshResult } from "./sessionVault";
import type { UpdateState } from "./updates";

const api = {
  platform: process.platform,
  versions: {
    node: process.versions.node,
    chrome: process.versions.chrome,
    electron: process.versions.electron,
  },
  minimize: () => ipcRenderer.send("minimize"),
  maximize: () => ipcRenderer.send("maximize"),
  close: () => ipcRenderer.send("close"),
  onMaximizeChange: (callback: (isMaximized: boolean) => void) => {
    ipcRenderer.on("window-state-changed", (_event, isMaximized: boolean) => {
      callback(isMaximized);
    });
  },
  /** Settings of the desktop app itself (the tray), and the version that is running. */
  desktop: {
    get: (): Promise<DesktopSettings & { version: string }> => ipcRenderer.invoke("desktop:get"),
    set: (patch: Partial<DesktopSettings>): Promise<DesktopSettings> => ipcRenderer.invoke("desktop:set", patch),
    onChange: (callback: (settings: DesktopSettings) => void): (() => void) => {
      const listener = (_event: unknown, settings: DesktopSettings) => callback(settings);
      ipcRenderer.on("desktop:settings", listener);
      return () => ipcRenderer.removeListener("desktop:settings", listener);
    },
    /** Bring the window back, from the tray or behind other windows. */
    show: () => ipcRenderer.send("desktop:show"),
    /** The unread count for the dock or taskbar; `picture` is the badge Windows draws over the button. */
    badge: (count: number, picture: string | null) => ipcRenderer.send("desktop:badge", count, picture),
    /** The route a `pufferblow://` link asked for before the page was up, if any. */
    takeLink: (): Promise<string | null> => ipcRenderer.invoke("desktop:take-link"),
    /** Routes asked for while running: a link, or the menu's Settings item. */
    onNavigate: (callback: (route: string) => void): (() => void) => {
      const listener = (_event: unknown, route: string) => callback(route);
      ipcRenderer.on("desktop:navigate", listener);
      return () => ipcRenderer.removeListener("desktop:navigate", listener);
    },
  },
  /** The call outside the window: the overlay over a game, and the shortcuts that work in every program. */
  voice: {
    /** The call as it is now, or null when there is none. */
    report: (call: OverlayCall | null) => ipcRenderer.send("voice:report", call),
    onCommand: (callback: (command: OverlayCommand) => void): (() => void) => {
      const listener = (_event: unknown, command: OverlayCommand) => callback(command);
      ipcRenderer.on("voice:command", listener);
      return () => ipcRenderer.removeListener("voice:command", listener);
    },
    /** Let go of the shortcuts while a new one is being recorded. */
    pauseShortcuts: (paused: boolean) => ipcRenderer.send("voice:pause-shortcuts", paused),
    /** The shortcuts another program already holds. */
    refusedShortcuts: (): Promise<ShortcutSetting[]> => ipcRenderer.invoke("voice:refused-shortcuts"),
  },
  /** The log file, kept by the main process (`electron/log.ts`); it leaves out what is below its own level. */
  logs: {
    write: (level: string, scope: string, text: string) => ipcRenderer.send("logs:write", level, scope, text),
    openFolder: (): Promise<void> => ipcRenderer.invoke("logs:open"),
    /** Asks where to save one file with all the logs. False when that was cancelled. */
    save: (): Promise<boolean> => ipcRenderer.invoke("logs:save"),
  },
  /** Updates download in the background; `install` restarts into a downloaded one. */
  updates: {
    state: (): Promise<UpdateState> => ipcRenderer.invoke("updates:state"),
    check: (): Promise<void> => ipcRenderer.invoke("updates:check"),
    install: (): Promise<boolean> => ipcRenderer.invoke("updates:install"),
    onState: (callback: (state: UpdateState) => void): (() => void) => {
      const listener = (_event: unknown, state: UpdateState) => callback(state);
      ipcRenderer.on("updates:state", listener);
      return () => ipcRenderer.removeListener("updates:state", listener);
    },
  },
  /**
   * The refresh token, held by the main process. `store` hands it over at sign-in (false when this
   * system has no keychain, and the page keeps it itself); after that only access tokens come back.
   */
  session: {
    available: (): Promise<boolean> => ipcRenderer.invoke("session:available"),
    store: (apiUrl: string, refreshToken: string, remember: boolean, account?: string): Promise<boolean> =>
      ipcRenderer.invoke("session:store", apiUrl, refreshToken, remember, account),
    /** Make a stored account the one refresh, revoke and clear act on. */
    activate: (account: string): Promise<boolean> => ipcRenderer.invoke("session:activate", account),
    /** Give an account stored before accounts had names its real name. */
    rename: (from: string, to: string): Promise<boolean> => ipcRenderer.invoke("session:rename", from, to),
    /** Forget one account's refresh token, whichever is active. */
    forget: (account: string): Promise<void> => ipcRenderer.invoke("session:forget", account),
    /** Renew the active account, or the one named. */
    refresh: (account?: string): Promise<RefreshResult> => ipcRenderer.invoke("session:refresh", account),
    revoke: (): Promise<void> => ipcRenderer.invoke("session:revoke"),
    clear: (): Promise<void> => ipcRenderer.invoke("session:clear"),
  },
};

contextBridge.exposeInMainWorld("electron", api);

export type ElectronApi = typeof api;
