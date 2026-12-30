import { parsePuff, PUFF_FACES, puffReaction } from "@pufferblow/spines";
import type { CatalogItem } from "./api";

/**
 * Pufferblow's own emoji: the six puffer faces from spines, there on every server. Typed `:puff_happy:` like a
 * server's custom emoji, and as a reaction they are the `puff:<face>` the message menu already offers.
 */
export const PUFF_EMOJI: readonly CatalogItem[] = PUFF_FACES.map(({ face, label }) => {
  const reaction = puffReaction(face);
  return {
    sticker_id: reaction,
    sticker_url: parsePuff(reaction)?.url ?? "",
    filename: `${face}.svg`,
    display_name: `${label} puffer`,
    alias: `puff_${face}`,
    kind: "emoji",
    is_active: true,
  };
});

/** Whether an item is one of ours, shipped with the app, rather than one the server keeps. */
export const isPuff = (item: Pick<CatalogItem, "sticker_id">) => parsePuff(item.sticker_id) !== undefined;

/** What reacting with an item is stored as. */
export const reactionOf = (item: Pick<CatalogItem, "sticker_id">) => (isPuff(item) ? item.sticker_id : `sticker:${item.sticker_id}`);
