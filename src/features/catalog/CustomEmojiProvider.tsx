import { useMemo, type ReactNode } from "react";
import { kindOf, type CatalogItem } from "./api";
import { CustomEmojiContext, type CustomEmojiIndex } from "./customEmojiContext";
import { useCatalog } from "./hooks";
import { PUFF_EMOJI } from "./puffs";

/** Makes the instance's custom emoji, and the puffer faces every instance has, available to everything below, so `:alias:` in text and `sticker:<id>` reactions can be drawn. */
export function CustomEmojiProvider({ children }: { children: ReactNode }) {
  const { data } = useCatalog();
  const index = useMemo<CustomEmojiIndex>(() => {
    // Ours first, so a server that uses one of the names itself wins.
    const byAlias = new Map<string, CatalogItem>(PUFF_EMOJI.map((item) => [item.alias!, item]));
    const byId = new Map<string, CatalogItem>();
    for (const item of data ?? []) {
      byId.set(item.sticker_id, item);
      if (kindOf(item) === "emoji" && item.alias) byAlias.set(item.alias, item);
    }
    return { byAlias, byId };
  }, [data]);
  return <CustomEmojiContext.Provider value={index}>{children}</CustomEmojiContext.Provider>;
}
