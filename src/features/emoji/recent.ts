import { createLogger } from "../../lib/logger";

/** What this device picks most, and the skin tone it picks it in. The keys are the ones the previous picker used. */
const COUNTS = "emoji-mart.frequently";
const TONE = "emoji-mart.skin";
const STARTERS = ["+1", "joy", "heart", "tada", "fire", "eyes", "sob", "pray", "100"];

const log = createLogger("emoji");

function counts(): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(COUNTS) ?? "null");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

const store = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    log.warn("couldn't remember the emoji choice");
  }
};

/** The most used first, topped up with a few everybody uses. A custom emoji is kept as `:alias:`. */
export function frequentEmoji(): string[] {
  const used = Object.entries(counts())
    .sort(([, a], [, b]) => b - a)
    .map(([id]) => id);
  return [...new Set([...used, ...STARTERS])];
}

export function countEmoji(id: string): void {
  const all = counts();
  store(COUNTS, { ...all, [id]: (all[id] ?? 0) + 1 });
}

/** 0 is the plain yellow, 1 to 5 light to dark. */
export function savedTone(): number {
  const tone = Number(localStorage.getItem(TONE) ?? 1) - 1;
  return tone >= 0 && tone <= 5 ? tone : 0;
}

export const saveTone = (tone: number) => store(TONE, tone + 1);
