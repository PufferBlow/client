/** Where the window was and how big, so it opens the way it was left. Kept in `window.json` in the user's data folder. */

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowState {
  width: number;
  height: number;
  /** Absent until the window has been placed once: the system then picks the spot. */
  x?: number;
  y?: number;
  maximized: boolean;
}

export const DEFAULT_WINDOW: WindowState = { width: 1280, height: 800, maximized: false };
export const MIN_WIDTH = 900;
export const MIN_HEIGHT = 600;

/** How much of the window's top edge must be on a screen for it to be reachable with the mouse. */
const GRAB_WIDTH = 120;
const GRAB_HEIGHT = 32;

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const reachable = (x: number, y: number, width: number, area: Bounds) =>
  Math.min(x + width, area.x + area.width) - Math.max(x, area.x) >= GRAB_WIDTH && y >= area.y && y <= area.y + area.height - GRAB_HEIGHT;

/**
 * Reads a saved state. `workAreas` are the usable rectangles of the screens now attached: a window saved on a
 * screen that has since gone keeps its size but not its position, so it can't open out of reach.
 */
export function parseWindowState(raw: string | null, workAreas: Bounds[]): WindowState {
  if (!raw) return { ...DEFAULT_WINDOW };
  let value: Partial<WindowState> | null;
  try {
    value = JSON.parse(raw) as Partial<WindowState> | null;
  } catch {
    return { ...DEFAULT_WINDOW };
  }
  const { width, height, x, y, maximized } = value ?? {};
  const state: WindowState = {
    width: isNumber(width) ? Math.max(MIN_WIDTH, Math.round(width)) : DEFAULT_WINDOW.width,
    height: isNumber(height) ? Math.max(MIN_HEIGHT, Math.round(height)) : DEFAULT_WINDOW.height,
    maximized: maximized === true,
  };
  if (isNumber(x) && isNumber(y) && workAreas.some((area) => reachable(x, y, state.width, area))) {
    state.x = Math.round(x);
    state.y = Math.round(y);
  }
  return state;
}
