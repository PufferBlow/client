import type { ElectronApi } from "../../electron/preload";
import type { OverlayApi } from "../../electron/overlayPreload";

declare global {
  interface Window {
    /** The desktop app's bridge (`electron/preload.ts`); absent in a browser. */
    electron?: ElectronApi;
    /** The voice overlay's bridge (`electron/overlayPreload.ts`); only in the overlay's own window. */
    overlay?: OverlayApi;
  }
}

export {};
