import type { MenuItemConstructorOptions } from "electron";

/** The parts of Electron's `context-menu` event the menu is built from. */
export interface ContextParams {
  isEditable: boolean;
  selectionText: string;
  linkURL: string;
  misspelledWord: string;
  dictionarySuggestions: string[];
  editFlags: { canCut: boolean; canCopy: boolean; canPaste: boolean; canSelectAll: boolean };
}

export interface ContextActions {
  replaceMisspelling: (word: string) => void;
  addToDictionary: (word: string) => void;
  copyLink: (url: string) => void;
}

/**
 * The right-click menu a desktop app has on text: spelling, cut, copy, paste. Empty where there is nothing to act on.
 * Messages, channels and people have the page's own menus, which stop this one from opening.
 */
export function contextMenuTemplate(params: ContextParams, actions: ContextActions): MenuItemConstructorOptions[] {
  const groups: MenuItemConstructorOptions[][] = [];
  const { editFlags, misspelledWord } = params;

  if (params.isEditable && misspelledWord) {
    const suggestions = params.dictionarySuggestions.slice(0, 5).map((word) => ({ label: word, click: () => actions.replaceMisspelling(word) }));
    groups.push([
      ...(suggestions.length ? suggestions : [{ label: "No suggestions", enabled: false }]),
      { label: "Add to dictionary", click: () => actions.addToDictionary(misspelledWord) },
    ]);
  }
  if (/^https?:\/\//i.test(params.linkURL)) groups.push([{ label: "Copy link", click: () => actions.copyLink(params.linkURL) }]);
  if (params.isEditable) {
    groups.push([
      { role: "cut", enabled: editFlags.canCut },
      { role: "copy", enabled: editFlags.canCopy },
      { role: "paste", enabled: editFlags.canPaste },
      { type: "separator" },
      { role: "selectAll", enabled: editFlags.canSelectAll },
    ]);
  } else if (params.selectionText.trim()) {
    groups.push([{ role: "copy" }]);
  }

  return groups.flatMap((group, i) => (i ? [{ type: "separator" as const }, ...group] : group));
}
