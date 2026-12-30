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
import "./styles/app.css";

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

createRoot(rootElement).render(
  <StrictMode>
    {/* With something to show, the start-up screen would only be in the way. */}
    <PreloadGate {...(restored ? { minMs: 0 } : {})}>
      <QueryClientProvider client={queryClient}>
        {/* Pictures the instance serves (a role badge's image) are addressed by the app, not the design package. */}
        <AssetUrlContext.Provider value={resolveAssetUrl}>
          <RouterProvider router={router} />
          <Toaster />
        </AssetUrlContext.Provider>
      </QueryClientProvider>
    </PreloadGate>
  </StrictMode>,
);
