import type { MenuItemConstructorOptions } from "electron";

/**
 * The application menu. macOS shows it, and needs its Edit items for copy and paste to work at all; on Windows and
 * Linux the bar is hidden and only the keys count. Reload and the developer tools are for runs from source.
 */
export function appMenuTemplate(platform: string, development: boolean, openSettings: () => void): MenuItemConstructorOptions[] {
  const developer: MenuItemConstructorOptions[] = development ? [{ role: "reload" }, { role: "toggleDevTools" }, { type: "separator" }] : [];
  return [
    ...(platform === "darwin"
      ? [
          {
            label: "Pufferblow",
            submenu: [
              { role: "about" },
              { type: "separator" },
              { label: "Settings…", accelerator: "Cmd+,", click: openSettings },
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    { role: "editMenu" },
    {
      label: "View",
      submenu: [...developer, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }],
    },
    { role: "windowMenu" },
  ];
}
