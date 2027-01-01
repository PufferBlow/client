import type { Bounds } from "./windowState";

/** The voice overlay's data: what the page says about the call, and where on the screen the overlay sits. */

export interface OverlayPerson {
  id: string;
  name: string;
  /** An address the overlay can load, or null for the default face. */
  picture: string | null;
  speaking: boolean;
  muted: boolean;
  deafened: boolean;
  /** The person using this computer. */
  self: boolean;
}

export interface OverlayCall {
  channel: string;
  status: "connecting" | "connected" | "failed";
  muted: boolean;
  deafened: boolean;
  people: OverlayPerson[];
}

/** What can be asked of the call from outside the main window. */
export type OverlayCommand = "mute" | "deafen" | "leave" | "rejoin";
export const OVERLAY_COMMANDS: readonly OverlayCommand[] = ["mute", "deafen", "leave", "rejoin"];

/** Everything the overlay's page draws. */
export interface OverlayView {
  call: OverlayCall | null;
  /** Open for the mouse, with buttons. Otherwise it only shows, and clicks go to the game under it. */
  controls: boolean;
  onlySpeaking: boolean;
  /** It sits on the right half of the screen, so names line up on the right. */
  onRight: boolean;
  /** The shortcut that opens and closes the controls. */
  shortcut: string;
}

/**
 * Where the overlay sits, as a share of the free room on its screen: 0 is the left or top edge, 1 the right or
 * bottom. An overlay on the right or the bottom so stays against that edge as people come and go.
 */
export interface OverlaySpot {
  x: number;
  y: number;
  /** The screen it was put on; the main one when that is gone. */
  display?: number;
}

export const DEFAULT_SPOT: OverlaySpot = { x: 0, y: 0.25 };
export const EDGE = 12;

const share = (value: unknown): value is number => typeof value === "number" && value >= 0 && value <= 1;

export function parseSpot(raw: string | null): OverlaySpot {
  try {
    const { x, y, display } = JSON.parse(raw ?? "null") as Partial<OverlaySpot>;
    if (share(x) && share(y)) return { x, y, ...(typeof display === "number" ? { display } : {}) };
  } catch {
    // Not placed yet, or a damaged file.
  }
  return { ...DEFAULT_SPOT };
}

export interface Size {
  width: number;
  height: number;
}

const room = (size: Size, area: Bounds) => ({ x: Math.max(0, area.width - size.width - 2 * EDGE), y: Math.max(0, area.height - size.height - 2 * EDGE) });

/** The overlay's window for a spot, always inside `area`. */
export function boundsAt(spot: OverlaySpot, size: Size, area: Bounds): Bounds {
  const free = room(size, area);
  return { x: Math.round(area.x + EDGE + free.x * spot.x), y: Math.round(area.y + EDGE + free.y * spot.y), width: size.width, height: size.height };
}

/** Let go this close to an edge, it goes against it. */
const SNAP = 24;

/** The spot of a window that was dragged somewhere. */
export function spotOf(bounds: Bounds, area: Bounds): Pick<OverlaySpot, "x" | "y"> {
  const free = room(bounds, area);
  const part = (offset: number, of: number) => {
    const from = offset - EDGE;
    if (from <= SNAP) return 0;
    return of - from <= SNAP ? 1 : from / of;
  };
  return { x: part(bounds.x - area.x, free.x), y: part(bounds.y - area.y, free.y) };
}

/** The size the overlay's page asks for: whole pixels, and no larger than the screen. */
export function clampSize(width: unknown, height: unknown, area: Bounds): Size {
  const side = (value: unknown, most: number) => (typeof value === "number" && Number.isFinite(value) ? Math.min(most, Math.max(1, Math.ceil(value))) : 1);
  return { width: side(width, area.width - 2 * EDGE), height: side(height, area.height - 2 * EDGE) };
}
