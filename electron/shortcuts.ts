/**
 * The keys that work while another program has the keyboard, written the way Electron takes them
 * (`CommandOrControl+Shift+M`). Shared by the main process, which registers them, and the page, which records them.
 */

const MODIFIERS = ["CommandOrControl", "Control", "Alt", "Shift"] as const;
const NAMED_KEYS = ["Space", "Up", "Down", "Left", "Right", "Insert", "Delete", "Home", "End", "PageUp", "PageDown"];
const FUNCTION_KEY = /^F([1-9]|1\d|2[0-4])$/;

const isKey = (key: string) => /^[A-Z0-9]$/.test(key) || /^num\d$/.test(key) || FUNCTION_KEY.test(key) || NAMED_KEYS.includes(key);

/** Whether `value` is a shortcut that may be taken from every other program. Empty means switched off. */
export function isShortcut(value: string): boolean {
  if (value === "") return true;
  const modifiers = value.split("+");
  const key = modifiers.pop()!;
  if (!isKey(key) || new Set(modifiers).size !== modifiers.length) return false;
  if (!modifiers.every((m) => (MODIFIERS as readonly string[]).includes(m))) return false;
  // A bare letter, or Shift and a letter, would stop that letter from being typed anywhere.
  return FUNCTION_KEY.test(key) || modifiers.some((m) => m !== "Shift");
}

export interface KeyPress {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

function keyOf({ key, code }: KeyPress): string | null {
  // Letters go by what is printed on the key; digits by their place, since Shift changes what they type.
  if (/^[a-z]$/i.test(key)) return key.toUpperCase();
  const place = /^(?:Key([A-Z])|Digit(\d))$/.exec(code);
  if (place) return place[1] ?? place[2]!;
  const pad = /^Numpad(\d)$/.exec(code);
  if (pad) return `num${pad[1]}`;
  const name = code.replace(/^Arrow/, "");
  return isKey(name) ? name : null;
}

/** The shortcut a key press stands for, or null while it is not one yet (only modifiers held, or a key that can't be used). */
export function shortcutFrom(press: KeyPress, platform: string): string | null {
  const key = keyOf(press);
  const mac = platform === "darwin";
  if (!key || (press.metaKey && !mac)) return null;
  const parts = [
    (mac ? press.metaKey : press.ctrlKey) && "CommandOrControl",
    mac && press.ctrlKey && "Control",
    press.altKey && "Alt",
    press.shiftKey && "Shift",
    key,
  ].filter(Boolean);
  const shortcut = parts.join("+");
  return isShortcut(shortcut) ? shortcut : null;
}

/** How a shortcut is written for people: `Ctrl+Shift+M`, or `⇧⌘M` on a Mac. */
export function shortcutText(shortcut: string, platform: string): string {
  const parts = shortcut.split("+").map((part) => part.replace(/^num/, "Num ").replace(/^Page/, "Page "));
  if (platform !== "darwin") return parts.map((part) => (part === "CommandOrControl" || part === "Control" ? "Ctrl" : part)).join("+");
  const marks: Record<string, string> = { Control: "⌃", Alt: "⌥", Shift: "⇧", CommandOrControl: "⌘" };
  const key = parts.pop()!;
  return ["Control", "Alt", "Shift", "CommandOrControl"].filter((m) => parts.includes(m)).map((m) => marks[m]).join("") + key;
}
