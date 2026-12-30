export const isMac = (): boolean => (window.electron?.platform ?? navigator.platform).toLowerCase().startsWith(window.electron ? "darwin" : "mac");

/** How a shortcut is written for this system. */
export const shortcutLabel = (key: string): string => (isMac() ? `⌘${key}` : `Ctrl+${key}`);
