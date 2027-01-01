import { contextBridge, ipcRenderer } from "electron";
import type { OverlayCommand, OverlayView } from "./overlay";

/** All the overlay's page can do: draw the call, say how large that is, and press its own buttons. */
const api = {
  platform: process.platform,
  view: (): Promise<OverlayView> => ipcRenderer.invoke("overlay:view"),
  onView: (callback: (view: OverlayView) => void): (() => void) => {
    const listener = (_event: unknown, view: OverlayView) => callback(view);
    ipcRenderer.on("overlay:view", listener);
    return () => ipcRenderer.removeListener("overlay:view", listener);
  },
  resize: (width: number, height: number) => ipcRenderer.send("overlay:resize", width, height),
  run: (command: OverlayCommand | "close" | "hide") => ipcRenderer.send("overlay:run", command),
};

contextBridge.exposeInMainWorld("overlay", api);

export type OverlayApi = typeof api;
