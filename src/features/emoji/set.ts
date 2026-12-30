import spriteSheet from "emoji-datasource-twitter/img/twitter/sheets-256/64.png";
import { MIN_QUERY } from "../../lib/shortcodes";

/** One picture in the sprite sheet: the emoji itself, or it in one of the five skin tones. */
interface Skin {
  native: string;
  x: number;
  y: number;
}

export interface EmojiEntry {
  id: string;
  name: string;
  keywords: string[];
  /** The plain one first; people and hands then have five more, light to dark. */
  skins: Skin[];
}

export interface EmojiCategory {
  id: string;
  emojis: EmojiEntry[];
}

export interface EmojiSet {
  categories: EmojiCategory[];
  byId: ReadonlyMap<string, EmojiEntry>;
  sheet: { cols: number; rows: number };
}

interface RawSet {
  categories: { id: string; emojis: string[] }[];
  emojis: Record<string, EmojiEntry>;
  sheet: { cols: number; rows: number };
}

export const SPRITE_SHEET = spriteSheet;

let loading: Promise<EmojiSet> | null = null;

/** The emoji and the picture sheet they are cut from, fetched the first time a picker opens and kept. */
export function loadEmojiSet(): Promise<EmojiSet> {
  loading ??= Promise.all([
    // The Twitter set: only the per-set files say where each emoji is in the sheet.
    import("@emoji-mart/data/sets/15/twitter.json").then((module) => module.default as unknown as RawSet),
    predecode(),
  ]).then(([raw]) => ({
    sheet: raw.sheet,
    byId: new Map(Object.entries(raw.emojis)),
    categories: raw.categories.map((c) => ({ id: c.id, emojis: c.emojis.flatMap((id) => raw.emojis[id] ?? []) })),
  }));
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

/** So the grid appears filled, not as blank tiles. Failing costs only that. */
async function predecode(): Promise<void> {
  const image = new Image();
  image.src = spriteSheet;
  await image.decode?.().catch(() => undefined);
}

/** Emoji for what was typed: shortcodes that start with it first, then names and keywords that do, then the rest. */
export function searchEmoji(set: EmojiSet, query: string): EmojiEntry[] {
  const words = query.toLowerCase().replace(/^:|:$/g, "").split(/[\s_]+/).filter(Boolean);
  if (words.length === 0) return [];
  const joined = words.join("_");
  const ranked: { entry: EmojiEntry; rank: number }[] = [];
  for (const entry of set.byId.values()) {
    const terms = [...entry.id.split(/[_-]/), ...entry.name.toLowerCase().split(/\s+/), ...entry.keywords];
    if (!words.every((w) => terms.some((t) => t.startsWith(w)) || (w.length > MIN_QUERY && entry.id.includes(w)))) continue;
    const rank = entry.id === joined ? 0 : entry.id.startsWith(joined) ? 1 : words.every((w) => entry.name.toLowerCase().includes(w)) ? 2 : 3;
    ranked.push({ entry, rank });
  }
  // Within a rank the set's own order stands, which puts the common ones first.
  return ranked.sort((a, b) => a.rank - b.rank).map((r) => r.entry);
}
