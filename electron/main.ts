import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, net, protocol, safeStorage, screen, shell, Tray } from "electron";
import { autoUpdater } from "electron-updater";
import { readFileSync, rmSync, statSync, writeFileSync } from "fs";
import { join } from "path";
import { pathToFileURL } from "url";
import { logAppEvents, logStart, logWindowEvents, notePageLogs } from "./appEvents";
import { appMenuTemplate } from "./appMenu";
import { APP_SCHEME, APP_URL, resolveAppFile } from "./appProtocol";
import { contextMenuTemplate } from "./contextMenu";
import { LINK_SCHEME, linkInArguments, routeForLink } from "./deepLink";
import { DesktopSettingsStore } from "./desktopSettings";
import { createMainLogger, LogFile, setLogFile } from "./log";
import { parseSpot, type OverlayCall } from "./overlay";
import { VoiceOverlay } from "./overlayWindow";
import { SessionVault } from "./sessionVault";
import { UpdateManager, type UpdateState, type Updater } from "./updates";
import { MIN_HEIGHT, MIN_WIDTH, parseWindowState } from "./windowState";

declare const __dirname: string;

// The installed app is served from app://pufferblow/ (see appProtocol.ts). The scheme has to be declared before the app is ready.
protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let settings: DesktopSettingsStore;
let updates: UpdateManager;
let voiceOverlay: VoiceOverlay;
/** True once the app is really going away (Quit in the tray menu, Cmd+Q, an update restart), so the close button stops hiding. */
let quitting = false;

// A second launch (the desktop shortcut, a link) shows the window that is already running instead of starting another.
const firstInstance = app.requestSingleInstanceLock();
if (!firstInstance) app.quit();

const log = createMainLogger("app");
/** A run from source logs everything, and prints it in the terminal it was started from. */
const logFile = new LogFile({
  directory: app.getPath("logs"),
  home: app.getPath("home"),
  level: app.isPackaged ? "info" : "debug",
  echo: app.isPackaged ? undefined : (line) => process.stdout.write(line),
});
// The terminal can go away before the app does.
process.stdout.on("error", () => undefined);
if (firstInstance) {
  setLogFile(logFile);
  logAppEvents();
}

app.on("second-instance", (_event, argv) => {
  log.info("started again; showing the window that is already open");
  showWindow();
  openLink(linkInArguments(argv));
});
// macOS hands links over as an event, which can arrive before the app is ready.
app.on("open-url", (event, url) => {
  event.preventDefault();
  if (mainWindow) showWindow();
  openLink(url);
});
app.on("before-quit", () => {
  quitting = true;
});

/** A route asked for by a link before the page was there to take it. */
let pendingRoute: string | null = null;

function openLink(link: string | undefined) {
  const route = link ? routeForLink(link) : null;
  if (link) log.info(route ? "opened by a link" : "ignored a link that isn't a place in the app");
  if (!route) return;
  if (mainWindow && !mainWindow.webContents.isLoading()) mainWindow.webContents.send("desktop:navigate", route);
  else pendingRoute = route;
}

/** Makes the installed app the one `pufferblow://` links open. A run from source leaves the system alone. */
function registerLinks() {
  if (app.isPackaged) app.setAsDefaultProtocolClient(LINK_SCHEME);
}

/** Only an installed app may put itself among the programs that start at sign-in: from source it would be Electron. */
function applyLoginItem(openAtLogin: boolean) {
  if (app.isPackaged && process.platform !== "linux") app.setLoginItemSettings({ openAtLogin });
}

function showWindow() {
  if (!mainWindow) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** What Windows groups the taskbar button and its menu under. The installed app has the same (`build.appId`). */
const APP_ID = "space.pufferblow.client";
app.setAppUserModelId(APP_ID);

/** The Pufferblow mark, for the window and taskbar. Dev runs from `public/`; a build has it in `dist/`. */
const windowIcon = join(__dirname, process.env.VITE_DEV_SERVER_URL ? "../public/icon.png" : "../dist/icon.png");

// The theme's background and title bar colours (`@pufferblow/spines`), painted before the page is.
const BACKGROUND = "#0a0a0a";
const TITLE_BAR = "#121212";
const TITLE_BAR_SYMBOLS = "#e0e0e0";
const TITLE_BAR_SYMBOLS_BLURRED = "#6b6b6b";
/** The page's title bar is 40px with a 1px border under it, which the window controls must not cover. */
const overlay = (symbolColor: string) => ({ color: TITLE_BAR, symbolColor, height: 39 });

/**
 * The window buttons are the system's own where it can draw them: traffic lights on macOS, and on Windows the
 * overlay that keeps Snap Layouts. Linux gets the page's buttons in a frameless window.
 */
const chrome: Electron.BrowserWindowConstructorOptions =
  process.platform === "win32"
    ? { titleBarStyle: "hidden", titleBarOverlay: overlay(TITLE_BAR_SYMBOLS) }
    : process.platform === "darwin"
      ? { titleBarStyle: "hidden", trafficLightPosition: { x: 13, y: 12 } }
      : { frame: false, titleBarStyle: "hidden" };

const windowStateFile = () => join(app.getPath("userData"), "window.json");

function readWindowState() {
  let raw: string | null = null;
  try {
    raw = readFileSync(windowStateFile(), "utf8");
  } catch {
    // First run.
  }
  return parseWindowState(raw, screen.getAllDisplays().map((display) => display.workArea));
}

/** Saves where the window is as it changes, so it is kept even if the app is killed. */
function rememberWindowState(window: BrowserWindow) {
  let timer: NodeJS.Timeout | undefined;
  const save = () => {
    clearTimeout(timer);
    if (window.isDestroyed() || window.isMinimized() || window.isFullScreen()) return;
    // The normal bounds, so un-maximizing after a restart returns to the size from before.
    try {
      writeFileSync(windowStateFile(), JSON.stringify({ ...window.getNormalBounds(), maximized: window.isMaximized() }));
    } catch {
      // The window just opens at its last saved place next time.
    }
  };
  const saveSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(save, 500);
  };
  window.on("resize", saveSoon);
  window.on("move", saveSoon);
  window.on("maximize", save);
  window.on("unmaximize", save);
  window.on("close", save);
}

function createWindow() {
  const { maximized, ...bounds } = readWindowState();
  mainWindow = new BrowserWindow({
    icon: windowIcon,
    ...bounds,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    title: "Pufferblow",
    backgroundColor: BACKGROUND,
    ...chrome,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
    show: false,
  });

  // A run from the source tree is electron.exe, so Windows would head the taskbar menu with "Electron" and its icon.
  // Saying what this window is fixes that; an installed build is already named and iconed by the installer.
  if (process.platform === "win32" && !app.isPackaged) {
    mainWindow.setAppDetails({
      appId: APP_ID,
      appIconPath: join(__dirname, "../build/icon.ico"),
      appIconIndex: 0,
      relaunchCommand: `"${process.execPath}" "${app.getAppPath()}"`,
      relaunchDisplayName: "Pufferblow",
    });
  }

  mainWindow.on("ready-to-show", () => {
    // `maximize` also shows a hidden window, so it waits until there is something to show.
    if (maximized) mainWindow?.maximize();
    mainWindow?.show();
  });
  rememberWindowState(mainWindow);
  logWindowEvents(mainWindow);

  // The close button hides the window and leaves the app in the tray, like Discord; Quit in the tray menu ends it.
  mainWindow.on("close", (event) => {
    if (quitting || !settings.get().closeToTray) return;
    event.preventDefault();
    mainWindow?.hide();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
    // The call went with the page, and a window left open would keep the app from ending.
    voiceOverlay.setCall(null);
  });
  // The overlay is for when another program is in front.
  mainWindow.on("focus", () => voiceOverlay.refresh());
  mainWindow.on("blur", () => voiceOverlay.refresh());
  // A page that reloads or crashes takes its call with it, and can't say so.
  mainWindow.webContents.on("did-start-navigation", ({ isMainFrame, isSameDocument }) => {
    if (!isMainFrame || isSameDocument) return;
    voiceOverlay.pauseShortcuts(false);
    voiceOverlay.setCall(null);
  });
  mainWindow.webContents.on("render-process-gone", () => voiceOverlay.setCall(null));

  mainWindow.on("maximize", () => {
    mainWindow?.webContents.send("window-state-changed", true);
  });

  mainWindow.on("unmaximize", () => {
    mainWindow?.webContents.send("window-state-changed", false);
  });

  // The system's buttons dim with the rest of the title bar while another window has focus.
  if (process.platform === "win32") {
    mainWindow.on("focus", () => mainWindow?.setTitleBarOverlay(overlay(TITLE_BAR_SYMBOLS)));
    mainWindow.on("blur", () => mainWindow?.setTitleBarOverlay(overlay(TITLE_BAR_SYMBOLS_BLURRED)));
  }

  // Links to other sites open in the default browser, never inside the app window.
  const openInBrowser = (url: string) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  };
  mainWindow.webContents.setWindowOpenHandler((details) => {
    openInBrowser(details.url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const current = mainWindow?.webContents.getURL() ?? "";
    let sameOrigin = false;
    try {
      sameOrigin = new URL(url).origin === new URL(current).origin;
    } catch {
      // An unparsable address is not the app's own.
    }
    if (sameOrigin || url === current) return;
    event.preventDefault();
    openInBrowser(url);
  });

  const { webContents } = mainWindow;
  webContents.on("context-menu", (_event, params) => {
    const template = contextMenuTemplate(params, {
      replaceMisspelling: (word) => webContents.replaceMisspelling(word),
      addToDictionary: (word) => webContents.session.addWordToSpellCheckerDictionary(word),
      copyLink: (url) => clipboard.writeText(url),
    });
    if (template.length > 0) Menu.buildFromTemplate(template).popup({ window: mainWindow ?? undefined });
  });
  // The back and forward buttons on the side of a mouse.
  mainWindow.on("app-command", (_event, command) => {
    if (command === "browser-backward") webContents.navigationHistory.goBack();
    if (command === "browser-forward") webContents.navigationHistory.goForward();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadURL(APP_URL);
  }
}

function trayMenu(): Electron.Menu {
  const state = updates.current();
  return Menu.buildFromTemplate([
    { label: "Open Pufferblow", click: showWindow },
    { type: "separator" },
    state.status === "ready"
      ? { label: `Restart to update to ${state.version}`, click: () => updates.install() }
      : { label: "Check for updates", enabled: state.status !== "unsupported" && state.status !== "checking", click: () => void updates.check() },
    {
      label: "Close button hides to the tray",
      type: "checkbox",
      checked: settings.get().closeToTray,
      click: (item) => {
        settings.set({ closeToTray: item.checked });
        mainWindow?.webContents.send("desktop:settings", settings.get());
      },
    },
    { type: "separator" },
    { label: "Open log folder", click: () => void openLogFolder() },
    { label: "Quit Pufferblow", click: () => app.quit() },
  ]);
}

/** Detailed logs are a choice in the settings; a run from source always has them. */
function applyLogLevel() {
  logFile.level = settings.get().detailedLogs || !app.isPackaged ? "debug" : "info";
}

async function openLogFolder(): Promise<void> {
  const problem = await shell.openPath(logFile.directory);
  if (problem) log.warn(`couldn't open the log folder: ${problem}`);
}

/** Asks where to put one file with every log still kept. False when the person changed their mind. */
async function saveLogs(): Promise<boolean> {
  const options = { defaultPath: join(app.getPath("downloads"), `pufferblow-logs-${new Date().toISOString().slice(0, 10)}.txt`) };
  const { canceled, filePath } = await (mainWindow ? dialog.showSaveDialog(mainWindow, options) : dialog.showSaveDialog(options));
  if (canceled || !filePath) return false;
  writeFileSync(filePath, logFile.read());
  return true;
}

function createTray() {
  // 16px on Windows, 22px on most Linux panels, 18px in the macOS menu bar.
  const size = process.platform === "win32" ? 16 : process.platform === "darwin" ? 18 : 22;
  tray = new Tray(nativeImage.createFromPath(windowIcon).resize({ width: size, height: size }));
  tray.setToolTip("Pufferblow");
  tray.setContextMenu(trayMenu());
  // Windows and Linux: a click brings the window back. (macOS opens the menu.)
  tray.on("click", showWindow);
}

function createUpdates() {
  const packaged = app.isPackaged;
  autoUpdater.logger = createMainLogger("updates");
  updates = new UpdateManager({
    updater: autoUpdater as unknown as Updater,
    enabled: packaged,
    disabledReason: "Updates are off when running from the source tree.",
    onState: (state: UpdateState) => {
      mainWindow?.webContents.send("updates:state", state);
      tray?.setContextMenu(trayMenu());
    },
  });
}

/** The refresh token lives here, encrypted with the OS keychain; see `sessionVault.ts`. */
function createSessionVault(): SessionVault {
  const file = join(app.getPath("userData"), "session.bin");
  return new SessionVault({
    encryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (sealed) => safeStorage.decryptString(Buffer.from(sealed)),
    read: () => {
      try {
        return readFileSync(file);
      } catch {
        return null;
      }
    },
    write: (sealed) => writeFileSync(file, sealed, { mode: 0o600 }),
    remove: () => rmSync(file, { force: true }),
    // Chromium's network stack: honours the system proxy and certificate store, like the page does.
    fetch: (url, init) => net.fetch(url, init),
  });
}

function createOverlay() {
  const file = join(app.getPath("userData"), "overlay.json");
  voiceOverlay = new VoiceOverlay({
    preload: join(__dirname, "overlayPreload.js"),
    url: new URL("overlay.html", process.env.VITE_DEV_SERVER_URL ?? APP_URL).toString(),
    settings: () => settings.get(),
    mainWindow: () => mainWindow,
    spot: {
      read: () => {
        try {
          return parseSpot(readFileSync(file, "utf8"));
        } catch {
          return parseSpot(null);
        }
      },
      write: (spot) => {
        try {
          writeFileSync(file, JSON.stringify(spot));
        } catch {
          // It opens at its last saved place next time.
        }
      },
    },
    command: (command) => mainWindow?.webContents.send("voice:command", command),
  });
}

function serveApp() {
  const root = join(__dirname, "../dist");
  protocol.handle(APP_SCHEME, (request) => {
    const file = resolveAppFile(root, new URL(request.url).pathname, (path) => {
      try {
        return statSync(path).isFile();
      } catch {
        return false;
      }
    });
    return net.fetch(pathToFileURL(file).toString());
  });
}

app.whenReady().then(() => {
  if (!firstInstance) return;
  logStart();
  serveApp();
  const settingsFile = join(app.getPath("userData"), "desktop.json");
  settings = new DesktopSettingsStore({
    read: () => {
      try {
        return readFileSync(settingsFile, "utf8");
      } catch {
        return null;
      }
    },
    write: (text) => writeFileSync(settingsFile, text),
  });
  applyLogLevel();
  createUpdates();
  createOverlay();
  registerLinks();
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      appMenuTemplate(process.platform, !app.isPackaged, () => {
        showWindow();
        mainWindow?.webContents.send("desktop:navigate", "/settings");
      }),
    ),
  );
  // Started by a link: keep it until the page asks.
  openLink(linkInArguments(process.argv));
  createWindow();
  createTray();
  updates.start();

  const vault = createSessionVault();
  ipcMain.handle("session:available", () => vault.available());
  ipcMain.handle("session:store", (_event, apiUrl: unknown, refreshToken: unknown, remember: unknown, account: unknown) =>
    vault.store(apiUrl, refreshToken, remember, account ?? undefined),
  );
  ipcMain.handle("session:activate", (_event, account: unknown) => vault.activate(account));
  ipcMain.handle("session:rename", (_event, from: unknown, to: unknown) => vault.rename(from, to));
  ipcMain.handle("session:forget", (_event, account: unknown) => vault.forget(account));
  ipcMain.handle("session:refresh", (_event, account: unknown) => vault.refresh(account));
  ipcMain.handle("session:revoke", () => vault.revoke());
  ipcMain.handle("session:clear", () => vault.clear());

  ipcMain.handle("desktop:get", () => ({ ...settings.get(), version: app.getVersion() }));
  ipcMain.handle("desktop:set", (_event, patch: unknown) => {
    const next = settings.set(patch);
    applyLoginItem(next.openAtLogin);
    applyLogLevel();
    voiceOverlay.refresh();
    tray?.setContextMenu(trayMenu());
    return next;
  });
  ipcMain.handle("desktop:take-link", () => {
    const route = pendingRoute;
    pendingRoute = null;
    return route;
  });
  ipcMain.on("desktop:show", () => showWindow());
  // The unread count on the dock (macOS, Linux) or the taskbar button (Windows, which takes a picture drawn by the page).
  ipcMain.on("desktop:badge", (_event, count: unknown, picture: unknown) => {
    const unread = typeof count === "number" && Number.isInteger(count) && count > 0 ? count : 0;
    if (process.platform !== "win32") {
      app.setBadgeCount(unread);
      return;
    }
    const image = unread > 0 && typeof picture === "string" && picture.startsWith("data:image/png") ? nativeImage.createFromDataURL(picture) : null;
    mainWindow?.setOverlayIcon(image, image ? `${unread} unread` : "");
  });
  ipcMain.on("voice:report", (_event, call: OverlayCall | null) => voiceOverlay.setCall(call));
  ipcMain.on("voice:pause-shortcuts", (_event, paused: unknown) => voiceOverlay.pauseShortcuts(paused === true));
  ipcMain.handle("voice:refused-shortcuts", () => voiceOverlay.refusedShortcuts());
  ipcMain.handle("overlay:view", () => voiceOverlay.view());
  ipcMain.on("overlay:resize", (_event, width: unknown, height: unknown) => voiceOverlay.resize(width, height));
  ipcMain.on("overlay:run", (_event, command: unknown) => voiceOverlay.run(command));
  ipcMain.on("logs:write", (_event, level: unknown, scope: unknown, text: unknown) => {
    notePageLogs();
    logFile.write(level, scope, text);
  });
  ipcMain.handle("logs:open", () => openLogFolder());
  ipcMain.handle("logs:save", () => saveLogs());
  ipcMain.handle("updates:state", () => updates.current());
  ipcMain.handle("updates:check", () => updates.check());
  ipcMain.handle("updates:install", () => updates.install());

  ipcMain.on("minimize", () => mainWindow?.minimize());
  ipcMain.on("maximize", () => {
    if (mainWindow?.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow?.maximize();
    }
  });
  ipcMain.on("close", () => mainWindow?.close());

  app.on("activate", () => {
    showWindow();
  });
});

// The tray keeps the app running with every window hidden, so closing the last window does not end it.
// When the close button is set to quit, the window closing is what ends the app.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && !settings.get().closeToTray) app.quit();
});
