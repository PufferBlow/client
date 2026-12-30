import { describe, expect, it, vi } from "vitest";
import { contextMenuTemplate, type ContextParams } from "./contextMenu";

const actions = { replaceMisspelling: vi.fn(), addToDictionary: vi.fn(), copyLink: vi.fn() };
const params = (patch: Partial<ContextParams> = {}): ContextParams => ({
  isEditable: false,
  selectionText: "",
  linkURL: "",
  misspelledWord: "",
  dictionarySuggestions: [],
  editFlags: { canCut: false, canCopy: false, canPaste: true, canSelectAll: true },
  ...patch,
});
const names = (patch: Partial<ContextParams>) => contextMenuTemplate(params(patch), actions).map((i) => i.role ?? i.label ?? i.type);

describe("contextMenuTemplate", () => {
  it("is empty where there is nothing to act on", () => {
    expect(names({})).toEqual([]);
  });

  it("offers cut, copy, paste and select all in a text field", () => {
    expect(names({ isEditable: true })).toEqual(["cut", "copy", "paste", "separator", "selectAll"]);
  });

  it("puts spelling suggestions first", () => {
    expect(names({ isEditable: true, misspelledWord: "teh", dictionarySuggestions: ["the"] }).slice(0, 3)).toEqual(["the", "Add to dictionary", "separator"]);
  });

  it("copies selected text, and links to other sites", () => {
    expect(names({ selectionText: "hello" })).toEqual(["copy"]);
    expect(names({ linkURL: "https://example.org" })).toEqual(["Copy link"]);
    expect(names({ linkURL: "app://pufferblow/settings" })).toEqual([]);
  });
});
