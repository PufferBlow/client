import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn, DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@pufferblow/spines";

/** A key that picks an entry while the menu is open, and how it is written beside the entry. */
export interface MenuShortcut {
  /** As in `KeyboardEvent.key`, lower case. */
  key: string;
  label: string;
}

export type MenuEntry =
  | { kind: "item"; id: string; label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean; shortcut?: MenuShortcut }
  /** A row of compact buttons sharing an (unseen, announced) label, e.g. quick emoji reactions. */
  | { kind: "choices"; id: string; label: string; choices: { id: string; label: string; content: ReactNode; pressed?: boolean; onSelect: () => void }[] }
  | { kind: "separator"; id: string };

/** How long after opening the press that opened the menu can still move the focus. */
const OPENING_MS = 150;

const focusFirst = (menu: HTMLElement | null) => menu?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();

export interface ContextMenuProps {
  /** Where the pointer was (or the anchor's corner), in viewport coordinates. */
  x: number;
  y: number;
  entries: MenuEntry[];
  label: string;
  onClose: () => void;
}

/**
 * A floating menu anchored at a point. Closes on outside click, Escape, scroll, resize and blur;
 * arrow keys move between items and focus returns to where it was when the menu closes.
 */
export function ContextMenu({ x, y, entries, label, onClose }: ContextMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  // Radix gives focus back to its trigger, which here is a point: give it back to where it was instead. Read while
  // rendering, before anything in the menu has taken the focus.
  const [previous] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  // Development mounts everything twice (StrictMode). Giving the focus back between the two looked like a press outside
  // and closed the menu at once, so it waits to see that the menu is really gone.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current && previous?.isConnected) previous.focus();
      });
    };
  }, [previous]);

  // Outside presses, Escape and a window left are Radix's; scrolling and resizing would also leave the menu pointing at the wrong place.
  useEffect(() => {
    const close = () => onCloseRef.current();
    const onScroll = (e: Event) => {
      if (!menu.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, []);

  const [openedAt] = useState(() => performance.now());

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Tab") return onClose();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const picked = entries.find((entry) => entry.kind === "item" && !entry.disabled && entry.shortcut?.key === e.key.toLowerCase());
    if (picked?.kind !== "item") return;
    e.preventDefault(); // or the menu would look for an entry starting with that letter
    onClose();
    picked.onSelect();
  };

  return (
    // Keyed by the point, so a menu opened again elsewhere is measured there rather than sliding.
    <DropdownMenu key={`${x},${y}`} open modal={false} onOpenChange={(open) => !open && onCloseRef.current()}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden="true" data-menu-anchor="" style={{ position: "fixed", left: x, top: y, width: 0, height: 0 }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        ref={menu}
        aria-label={label}
        aria-labelledby={undefined}
        side="bottom"
        align="start"
        sideOffset={0}
        loop
        onKeyDown={onKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        // On Linux and macOS the menu opens as the button goes down, and the press then focuses what is under it. That is
        // not someone leaving the menu, which would close it as soon as it opened.
        onFocusOutside={(e) => {
          if (performance.now() - openedAt > OPENING_MS) return;
          e.preventDefault();
          focusFirst(menu.current);
        }}
        // Letting go of that same press over an entry must not pick it.
        onPointerUpCapture={(e) => e.button === 2 && e.stopPropagation()}
      >
        {entries.map((entry) => {
          if (entry.kind === "separator") return <DropdownMenuSeparator key={entry.id} />;

          if (entry.kind === "choices") {
            return (
              // The label is for assistive tech only; the choices speak for themselves on screen.
              <DropdownMenuGroup key={entry.id} aria-label={entry.label} className="flex items-center gap-0.5 px-1 py-1">
                {entry.choices.map((choice) => (
                  <DropdownMenuItem
                    key={choice.id}
                    variant="plain"
                    aria-label={choice.label}
                    aria-pressed={choice.pressed}
                    onSelect={choice.onSelect}
                    className={cn("grid h-8 w-8 place-items-center rounded-lg text-base data-[highlighted]:bg-hover", choice.pressed && "bg-primary/15")}
                  >
                    {choice.content}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            );
          }

          return (
            <DropdownMenuItem key={entry.id} variant={entry.danger ? "destructive" : "default"} disabled={entry.disabled} onSelect={entry.onSelect}>
              {entry.icon && <span className="grid h-4 w-4 shrink-0 place-items-center" aria-hidden="true">{entry.icon}</span>}
              <span className="flex-1">{entry.label}</span>
              {entry.shortcut && (
                <kbd aria-hidden="true" className="font-sans text-xs text-text-muted">
                  {entry.shortcut.label}
                </kbd>
              )}
            </DropdownMenuItem>
          );
        })}
        {/* A menu opened by the pointer focuses its box; start on the first action instead. */}
        <FocusFirst menu={menu} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FocusFirst({ menu }: { menu: React.RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    focusFirst(menu.current);
  }, [menu]);
  return null;
}
