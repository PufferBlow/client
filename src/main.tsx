import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { router } from "./router";
import { createAppQueryClient } from "./features/instance/queryClient";
import { keepCache, removeCache, restoreCache } from "./features/instance/persistCache";
import { getActiveAccountId, onSessionCleared } from "./services/auth";
import { AssetUrlContext, PreloadGate, Toaster } from "@pufferblow/spines";
import { resolveAssetUrl } from "./services/authed";
import { getStoredInstance } from "./services/instance";
import { logRenderError, logUncaughtErrors } from "./lib/errorLogging";
import { createLogger } from "./lib/logger";
import "./styles/app.css";

const log = createLogger("app");
logUncaughtErrors();
log.info("the page started", { account: getActiveAccountId(), instance: getStoredInstance()?.origin ?? null });
// Where the person was when something went wrong.
let shownPath = "";
const logPath = (path: string) => {
  if (path !== shownPath) log.info(`at ${path}`);
  shownPath = path;
};
logPath(router.state.location.pathname);
router.subscribe(({ location }) => logPath(location.pathname));
window.addEventListener("offline", () => log.warn("the computer went offline"));
window.addEventListener("online", () => log.info("the computer is online"));

const queryClient = createAppQueryClient();
// The last view comes back before anything is drawn, and is kept up to date from then on.
const restored = restoreCache(queryClient);
keepCache(queryClient);
// Signing out takes the saved copy with it.
onSessionCleared(() => {
  const account = getActiveAccountId();
  if (account) removeCache(account);
});

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Root element not found");

createRoot(rootElement, {
  onUncaughtError: (error, info) => logRenderError("the app stopped drawing", error, info),
  onRecoverableError: (error, info) => logRenderError("React recovered from an error", error, info),
}).render(
  <StrictMode>
    {/* With something to show, the start-up screen would only be in the way. */}
    <PreloadGate {...(restored ? { minMs: 0 } : {})}>
      <QueryClientProvider client={queryClient}>
        {/* Pictures the instance serves (a role badge's image) are addressed by the app, not the design package. */}
        <AssetUrlContext.Provider value={resolveAssetUrl}>
          <RouterProvider router={router} onError={(error, info) => logRenderError("a screen broke", error, info.errorInfo)} />
          <Toaster />
        </AssetUrlContext.Provider>
      </QueryClientProvider>
    </PreloadGate>
  </StrictMode>,
);
