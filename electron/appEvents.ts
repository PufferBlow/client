import { app, powerMonitor, safeStorage, type BrowserWindow } from "electron";
import { release } from "os";
import { createMainLogger } from "./log";

const log = createMainLogger("app");
const page = createMainLogger("page");

/** What the app is running on: the first thing anyone reading a log needs to know. */
export function logStart(): void {
  log.info(`Pufferblow ${app.getVersion()} started${app.isPackaged ? "" : " from source"}`, {
    system: `${process.platform} ${release()} ${process.arch}`,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    language: app.getLocale(),
    keychain: safeStorage.isEncryptionAvailable(),
  });
}

/** Failures nothing else catches, and what the computer does to the app: sleep, a killed process, a refused certificate. */
export function logAppEvents(): void {
  // The monitor only watches: what Electron does about the error (a dialog) stays the same.
  process.on("uncaughtExceptionMonitor", (error) => log.error("uncaught error in the main process", error));
  process.on("unhandledRejection", (reason) => log.error("unhandled rejection in the main process", reason instanceof Error ? reason : { reason: String(reason) }));
  app.on("render-process-gone", (_event, _contents, details) => {
    if (details.reason !== "clean-exit") log.error("the page's process ended", details);
  });
  app.on("child-process-gone", (_event, details) => {
    if (details.reason !== "clean-exit") log.error(`a ${details.type} process ended`, details);
  });
  app.on("certificate-error", (_event, _contents, url, error) => log.warn(`certificate refused for ${hostOf(url)}: ${error}`));
  app.on("will-quit", () => log.info("quitting"));
  // Only available once the app is ready. A connection that drops around these is explained by them.
  void app.whenReady().then(() => {
    powerMonitor.on("suspend", () => log.info("the computer is going to sleep"));
    powerMonitor.on("resume", () => log.info("the computer woke up"));
  });
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "an unreadable address";
  }
}

/** True once the page logs for itself, which it does before anything else unless its code didn't load. */
let pageLogs = false;
export const notePageLogs = () => {
  pageLogs = true;
};

/** A load given up on purpose, a look in the cache, and a failure without a reason (the page's own line says as much). */
const UNTELLING_ERRORS = new Set(["net::ERR_ABORTED", "net::ERR_CACHE_MISS", "net::ERR_FAILED"]);

/** The window: loading failures, hangs, and what Chromium itself complains about (a blocked request, a failed picture). */
export function logWindowEvents(window: BrowserWindow): void {
  const { webContents } = window;
  webContents.on("did-start-navigation", ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) pageLogs = false;
  });
  webContents.on("did-finish-load", () => log.debug("the page loaded"));
  webContents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
    // -3 is a load given up for another one.
    if (isMainFrame && code !== -3) log.error(`the page didn't load: ${description} (${code})`, { url });
  });
  webContents.on("preload-error", (_event, _path, error) => log.error("the preload script failed", error));
  // The page only learns that a request failed. Why (refused, no such host, a bad certificate) is known here.
  webContents.session.webRequest.onErrorOccurred(({ error, method, url }) => {
    if (!UNTELLING_ERRORS.has(error)) log.warn(`${method} ${url} got no answer: ${error}`);
  });
  window.on("unresponsive", () => log.warn("the window stopped responding"));
  window.on("responsive", () => log.info("the window responds again"));
  webContents.on("console-message", ({ level, message, sourceId, lineNumber }) => {
    // The page's own logger prints here too, and has already sent its lines to the file.
    if ((level !== "warning" && level !== "error") || message.startsWith("%c")) return;
    if (pageLogs && message.startsWith("Uncaught ")) return;
    page[level === "error" ? "error" : "warn"](message.slice(0, 1_000), ...(sourceId ? [{ at: `${sourceId}:${lineNumber}` }] : []));
  });
}
