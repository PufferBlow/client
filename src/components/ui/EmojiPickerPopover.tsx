import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Popover, PopoverAnchor, PopoverContent, Tabs, TabsContent, TabsList, TabsTrigger } from "@pufferblow/spines";
import type { CatalogItem } from "../../features/catalog/api";
import { CatalogPicker } from "./CatalogPicker";
import EmojiPicker from "./EmojiPicker";

// The emoji grid is 8 columns of 38px plus padding and scrollbar (332px) and 392px tall, under a 40px
// row of tabs, inside a 1px border; the popover is exactly this size from the first frame.
const TABS_HEIGHT = 40;
const EMOJI_SIZE = { width: 334, height: 394 };

type Tab = "emoji" | "custom" | "stickers";

interface Props {
  x: number;
  y: number;
  /** A standard emoji was chosen. */
  onSelect: (emoji: string) => void;
  /** A custom emoji of the instance was chosen. Without this the Custom tab is not offered. */
  onCustom?: (item: CatalogItem) => void;
  /** A sticker was chosen. Without this the Stickers tab is not offered. */
  onSticker?: (item: CatalogItem) => void;
  onClose: () => void;
}

/** The emoji picker floating at a point, dismissed like a menu (outside click, Escape, resize). */
export function EmojiPickerPopover({ x, y, onSelect, onCustom, onSticker, onClose }: Props) {
  const hasTabs = Boolean(onCustom ?? onSticker);
  const height = EMOJI_SIZE.height + (hasTabs ? TABS_HEIGHT : 0);
  const [tab, setTab] = useState<Tab>("emoji");
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  // Outside presses and Escape are Radix's. A resized or left window closes it too, and focus goes back where it was.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const close = () => onCloseRef.current();
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const tabs: ReadonlyArray<{ id: Tab; label: string }> = [
    { id: "emoji", label: "Emoji" },
    ...(onCustom ? [{ id: "custom" as const, label: "Custom" }] : []),
    ...(onSticker ? [{ id: "stickers" as const, label: "Stickers" }] : []),
  ];

  return (
    <Popover open onOpenChange={(open) => !open && onCloseRef.current()}>
      <PopoverAnchor asChild>
        <span aria-hidden="true" style={{ position: "fixed", left: x, top: y, width: 0, height: 0 }} />
      </PopoverAnchor>
      <PopoverContent
        key={`${x},${y}`}
        aria-label="Choose an emoji"
        side="bottom"
        sideOffset={0}
        style={{ width: EMOJI_SIZE.width, height }}
        className="z-[70] flex flex-col overflow-hidden rounded-2xl border border-border bg-surface-secondary shadow-modal"
        onContextMenu={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <Tabs value={tab} onValueChange={(next) => setTab(next as Tab)} className="flex min-h-0 flex-1 flex-col">
          {hasTabs && (
            <TabsList aria-label="Kinds of emoji" style={{ height: TABS_HEIGHT }} className="shrink-0 items-center border-b border-border-secondary px-2.5">
              {tabs.map((t) => (
                <TabsTrigger key={t.id} value={t.id}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          )}
          <TabsContent value={tab} className="min-h-0 flex-1">
            {tab === "emoji" && <EmojiPicker onSelect={(emoji) => onSelect(emoji.native)} />}
            {tab === "custom" && onCustom && <CatalogPicker kind="emoji" onPick={onCustom} />}
            {tab === "stickers" && onSticker && <CatalogPicker kind="sticker" onPick={onSticker} />}
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
