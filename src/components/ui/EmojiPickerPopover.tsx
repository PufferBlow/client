import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Popover, PopoverAnchor, PopoverContent, Tabs, TabsContent, TabsList, TabsTrigger } from "@pufferblow/spines";
import type { CatalogItem } from "../../features/catalog/api";
import type { StickerOrigin, StickerPlace } from "../../features/catalog/outside";
import EmojiPicker from "./EmojiPicker";
import { StickerPicker } from "./StickerPicker";

// The category rail (44px), nine columns of 40px and the scrollbar; the popover is this size from the first frame.
const SIZE = { width: 420, height: 496 };

type Tab = "emoji" | "stickers";

interface Props {
  x: number;
  y: number;
  /** A standard emoji was chosen. */
  onSelect: (emoji: string) => void;
  /** Which way it opens from the point: down and to the right, like a menu, unless told otherwise. */
  side?: "top" | "bottom";
  align?: "start" | "end";
  /** One of the server's own emoji was chosen. Without this they are not offered. */
  onCustom?: (item: CatalogItem) => void;
  /** A sticker was chosen. Without this the Stickers tab is not offered. */
  onSticker?: (item: CatalogItem, from?: StickerOrigin) => void;
  /** Where stickers are sent, to offer those of the person's other servers too. Without it, only this server's. */
  stickerPlace?: StickerPlace;
  onClose: () => void;
}

/** The emoji picker floating at a point, dismissed like a menu (outside click, Escape, resize). */
export function EmojiPickerPopover({ x, y, side = "bottom", align = "start", onSelect, onCustom, onSticker, stickerPlace, onClose }: Props) {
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

  return (
    <Popover open onOpenChange={(open) => !open && onCloseRef.current()}>
      <PopoverAnchor asChild>
        <span aria-hidden="true" style={{ position: "fixed", left: x, top: y, width: 0, height: 0 }} />
      </PopoverAnchor>
      <PopoverContent
        key={`${x},${y}`}
        aria-label="Choose an emoji"
        side={side}
        align={align}
        sideOffset={side === "top" ? 8 : 0}
        // A window too small for all of it gets a shorter grid rather than a cut-off one.
        style={{ width: SIZE.width, height: `min(${SIZE.height}px, var(--radix-popover-content-available-height))`, maxWidth: "calc(100vw - 16px)" }}
        className="z-[70] flex flex-col overflow-hidden rounded-xl bg-surface-secondary shadow-modal"
        // The search field takes the focus itself.
        onOpenAutoFocus={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <Tabs value={tab} onValueChange={(next) => setTab(next as Tab)} className="flex min-h-0 flex-1 flex-col">
          {onSticker && (
            <TabsList aria-label="What to pick" className="shrink-0 items-center px-2.5 pt-2.5">
              <TabsTrigger value="emoji">Emoji</TabsTrigger>
              <TabsTrigger value="stickers">Stickers</TabsTrigger>
            </TabsList>
          )}
          <TabsContent value={tab} className="min-h-0 flex-1">
            {tab === "stickers" && onSticker ? <StickerPicker onPick={onSticker} place={stickerPlace} /> : <EmojiPicker onSelect={(emoji) => onSelect(emoji.native)} onCustom={onCustom} />}
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
