import type { ErrorInfo } from "react";
import { createLogger } from "./logger";

const log = createLogger("app");

/** An error React or the router met while drawing, with the components it happened in. */
export function logRenderError(what: string, error: unknown, info?: Pick<ErrorInfo, "componentStack">): void {
  const components = info?.componentStack?.trim().split("\n").slice(0, 6).map((line) => line.trim().replace(/^at /, "").replace(/ \(.*\)$/, ""));
  log.error(what, error, components && { in: components });
}

/** Logs errors nothing caught. Returns a function that stops it. */
export function logUncaughtErrors(): () => void {
  const onError = (event: ErrorEvent) => {
    // Chromium's way of saying a layout settled a frame late. It means nothing here and comes in bursts.
    if (event.message.startsWith("ResizeObserver loop")) return;
    log.error("uncaught error", event.error instanceof Error ? event.error : { message: event.message });
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason;
    log.error("unhandled rejection", reason instanceof Error ? reason : { reason: String(reason) });
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
