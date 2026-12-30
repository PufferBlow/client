import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Apple, Car, Clock, Flag, Hash, Leaf, Lightbulb, Search, Smile, Trophy } from "lucide-react";
import { Button, fishUrl, Input, Label, PufferblowBrand, SpaceIcon } from "@pufferblow/spines";
import { kindOf, type CatalogItem } from "../../features/catalog/api";
import { catalogSrc, useCatalog } from "../../features/catalog/hooks";
import { countEmoji, frequentEmoji, savedTone, saveTone } from "../../features/emoji/recent";
import { loadEmojiSet, searchEmoji, SPRITE_SHEET, type EmojiEntry, type EmojiSet } from "../../features/emoji/set";
import { PUFF_EMOJI } from "../../features/catalog/puffs";
import { useServerInfo } from "../../features/server/hooks";
import { useServerAppearance } from "../../features/server/look";
import { NoMatch } from "./NoMatch";

export interface PickedEmoji {
  /** The emoji as a unicode string, e.g. "👍". */
  native: string;
}

interface Props {
  onSelect: (emoji: PickedEmoji) => void;
  /** One of the server's own emoji was chosen. Without this they are not offered. */
  onCustom?: (item: CatalogItem) => void;
}

const COLUMNS = 9;
const CELL = 40;
const HEADER = 32;
const FREQUENT_ROWS = 2;

const CATEGORIES: Record<string, { label: string; icon: ReactNode }> = {
  people: { label: "Smileys & people", icon: <Smile size={18} /> },
  nature: { label: "Animals & nature", icon: <Leaf size={18} /> },
  foods: { label: "Food & drink", icon: <Apple size={18} /> },
  activity: { label: "Activities", icon: <Trophy size={18} /> },
  places: { label: "Travel & places", icon: <Car size={18} /> },
  objects: { label: "Objects", icon: <Lightbulb size={18} /> },
  symbols: { label: "Symbols", icon: <Hash size={18} /> },
  flags: { label: "Flags", icon: <Flag size={18} /> },
};

type Cell = { key: string; code: string } & ({ entry: EmojiEntry } | { item: CatalogItem });

interface Section {
  id: string;
  label: string;
  icon: ReactNode;
  cells: Cell[];
}

const standard = (entry: EmojiEntry): Cell => ({ key: entry.id, code: `:${entry.id}:`, entry });
const custom = (item: CatalogItem): Cell => ({ key: `:${item.alias}:`, code: `:${item.alias}:`, item });

const skinOf = (entry: EmojiEntry, tone: number) => entry.skins[tone] ?? entry.skins[0]!;

function spriteStyle(entry: EmojiEntry, tone: number, sheet: EmojiSet["sheet"]): CSSProperties {
  const { x, y } = skinOf(entry, tone);
  return {
    backgroundImage: `url(${SPRITE_SHEET})`,
    backgroundSize: `${sheet.cols * 100}% ${sheet.rows * 100}%`,
    backgroundPosition: `${(100 / (sheet.cols - 1)) * x}% ${(100 / (sheet.rows - 1)) * y}%`,
  };
}

function Picture({ cell, tone, sheet, className }: { cell: Cell; tone: number; sheet: EmojiSet["sheet"]; className: string }) {
  if ("item" in cell) return <img src={catalogSrc(cell.item)} alt="" loading="lazy" draggable={false} className={`${className} object-contain`} />;
  return <span aria-hidden="true" className={`${className} block`} style={spriteStyle(cell.entry, tone, sheet)} />;
}

interface SectionProps {
  section: Section;
  sheet: EmojiSet["sheet"];
  tone: number;
  /** The highlighted cell, when it is in this section. */
  active: number | null;
}

/** Drawn once and left alone: moving over the grid only redraws the section the highlight is in. */
const SectionGrid = memo(function SectionGrid({ section, sheet, tone, active }: SectionProps) {
  const height = HEADER + Math.ceil(section.cells.length / COLUMNS) * CELL;
  return (
    // Off-screen sections are skipped by the browser, at their exact height so nothing jumps.
    <section data-section={section.id} aria-label={section.label} style={{ contentVisibility: "auto", containIntrinsicSize: `auto ${height}px` }}>
      <h3 style={{ height: HEADER }} className="sticky top-0 z-10 m-0 flex items-center bg-surface-secondary px-1.5 text-xs font-semibold text-text-tertiary">
        <span className="truncate">{section.label}</span>
      </h3>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${COLUMNS}, ${CELL}px)` }}>
        {section.cells.map((cell, i) => (
          <button
            key={cell.key}
            type="button"
            tabIndex={-1}
            aria-label={cell.code}
            data-cell={i}
            data-active={active === i || undefined}
            style={{ height: CELL }}
            className="grid cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 data-active:bg-active"
          >
            <Picture cell={cell} tone={tone} sheet={sheet} className="size-7" />
          </button>
        ))}
      </div>
    </section>
  );
});

/** The picker's layout in placeholder blocks, at full size, until the emoji have loaded. */
function GridSkeleton() {
  return (
    <div aria-hidden="true" className="grid pt-8" style={{ gridTemplateColumns: `repeat(${COLUMNS}, ${CELL}px)` }}>
      {Array.from({ length: COLUMNS * 7 }, (_, i) => (
        <span key={i} style={{ height: CELL }} className="grid place-items-center">
          <span className="size-6.5 animate-pulse rounded-full bg-surface-tertiary" />
        </span>
      ))}
    </div>
  );
}

function TonePicker({ set, tone, onTone }: { set: EmojiSet; tone: number; onTone: (tone: number) => void }) {
  const [open, setOpen] = useState(false);
  const hand = set.byId.get("wave");
  if (!hand) return null;
  const names = ["Default", "Light", "Medium-light", "Medium", "Medium-dark", "Dark"];
  return (
    <div className="relative shrink-0">
      <Button variant="plain" type="button" aria-label="Skin tone" title="Skin tone" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="grid size-9 place-items-center rounded-md hover:bg-hover">
        <span className="size-5.5" style={spriteStyle(hand, tone, set.sheet)} />
      </Button>
      {open && (
        <div role="group" aria-label="Skin tones" className="absolute right-0 top-0 z-20 flex rounded-md bg-surface-tertiary shadow-popover">
          {names.map((name, i) => (
            <Button variant="plain"
              key={name}
              type="button"
              aria-label={name}
              title={name}
              aria-pressed={i === tone}
              onClick={() => {
                onTone(i);
                setOpen(false);
              }}
              className={`grid size-9 place-items-center rounded-md hover:bg-active ${i === tone ? "bg-active" : ""}`}
            >
              <span className="size-5.5" style={spriteStyle(hand, i, set.sheet)} />
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Where the highlight is: a section and a cell in it. */
interface Spot {
  section: number;
  cell: number;
}

/**
 * The emoji to pick from: the ones used most, the server's own, then every standard one by category, with a search
 * over all of them. The pictures come from a bundled sheet, so it matches the rest of the app and works offline.
 * The search field keeps the focus; the arrow keys move the highlight and Enter picks it.
 */
export default function EmojiPicker({ onSelect, onCustom }: Props) {
  const [set, setSet] = useState<EmojiSet | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [tone, setTone] = useState(savedTone);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [current, setCurrent] = useState("frequent");
  const scroller = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  // Read once, so the row doesn't reorder under the pointer.
  const [frequent] = useState(frequentEmoji);

  const { id: serverId, avatar, look } = useServerAppearance();
  const { data: server } = useServerInfo();
  const serverName = server?.server_name ?? "This server";
  const { iconStyle, tone: serverTone, face } = look.icon;
  const serverIcon = useMemo(() => <SpaceIcon id={serverId} name={serverName} src={avatar} look={{ iconStyle, tone: serverTone, face }} size={20} />, [serverId, serverName, avatar, iconStyle, serverTone, face]);
  const wantsCustom = onCustom !== undefined;
  const { data: catalog } = useCatalog(wantsCustom);

  useEffect(() => {
    let gone = false;
    loadEmojiSet().then(
      (loaded) => !gone && setSet(loaded),
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [attempt]);

  const own = useMemo(() => (wantsCustom ? (catalog ?? []).filter((i) => kindOf(i) === "emoji" && i.is_active && i.alias).map(custom) : []), [catalog, wantsCustom]);
  // A name the server has taken for itself is the server's.
  const puffs = useMemo(() => (wantsCustom ? PUFF_EMOJI.map(custom).filter((p) => !own.some((o) => o.key === p.key)) : []), [own, wantsCustom]);
  const offered = useMemo(() => [...own, ...puffs], [own, puffs]);

  const browse = useMemo<Section[]>(() => {
    if (!set) return [];
    const byAlias = new Map(offered.map((c) => [c.key, c]));
    const used = frequent.flatMap((id) => {
      const entry = set.byId.get(id);
      return entry ? [standard(entry)] : (byAlias.get(id) ?? []);
    });
    return [
      { id: "frequent", label: "Frequently used", icon: <Clock size={18} />, cells: used.slice(0, COLUMNS * FREQUENT_ROWS) },
      ...(own.length ? [{ id: "custom", label: serverName, icon: serverIcon, cells: own }] : []),
      ...(puffs.length ? [{ id: "puffs", label: "Pufferfish", icon: <PufferblowBrand size={20} />, cells: puffs }] : []),
      ...set.categories.map((c) => ({ id: c.id, label: CATEGORIES[c.id]?.label ?? c.id, icon: CATEGORIES[c.id]?.icon, cells: c.emojis.map(standard) })),
    ];
  }, [set, offered, own, puffs, frequent, serverName, serverIcon]);

  const needle = useDeferredValue(query).trim();
  const found = useMemo<Section[] | null>(() => {
    if (!set || !needle) return null;
    const q = needle.toLowerCase().replace(/^:|:$/g, "");
    const pictures = offered.filter((c) => "item" in c && (c.key.includes(q) || c.item.display_name.toLowerCase().includes(q)));
    return [{ id: "results", label: "Search results", icon: null, cells: [...pictures, ...searchEmoji(set, needle).map(standard)] }];
  }, [set, needle, offered]);

  const sections = found ?? browse;
  // A search always has something ready for Enter: its best match, until the highlight is moved.
  const at = spot ?? (found ? { section: 0, cell: 0 } : null);
  const active = at ? sections[at.section]?.cells[at.cell] : undefined;

  const pick = (cell: Cell | undefined) => {
    if (!cell) return;
    countEmoji(cell.key);
    if ("item" in cell) onCustom?.(cell.item);
    else onSelect({ native: skinOf(cell.entry, tone).native });
  };

  const cellAt = (target: EventTarget): Spot | null => {
    const button = (target as Element).closest?.<HTMLElement>("[data-cell]");
    const section = button?.closest<HTMLElement>("[data-section]")?.dataset.section;
    const index = sections.findIndex((s) => s.id === section);
    return button && index >= 0 ? { section: index, cell: Number(button.dataset.cell) } : null;
  };

  const show = (next: Spot) => {
    setSpot(next);
    const id = sections[next.section]?.id;
    const box = scroller.current;
    const top = box?.querySelector<HTMLElement>(`[data-section="${id}"]`)?.offsetTop;
    if (!box || top === undefined) return;
    const y = top + HEADER + Math.floor(next.cell / COLUMNS) * CELL;
    if (y - HEADER < box.scrollTop) box.scrollTop = y - HEADER;
    else if (y + CELL > box.scrollTop + box.clientHeight) box.scrollTop = y + CELL - box.clientHeight;
  };

  const move = (key: string) => {
    const from = at ?? { section: 0, cell: -1 };
    if (!at) return show({ section: 0, cell: 0 });
    const size = (s: number) => sections[s]?.cells.length ?? 0;
    let { section, cell } = from;
    if (key === "ArrowRight") {
      cell += 1;
      if (cell >= size(section)) [section, cell] = [section + 1, 0];
    } else if (key === "ArrowLeft") {
      cell -= 1;
      if (cell < 0) [section, cell] = [section - 1, size(section - 1) - 1];
    } else if (key === "ArrowDown") {
      const lastRow = Math.floor((size(section) - 1) / COLUMNS);
      if (Math.floor(cell / COLUMNS) < lastRow) cell = Math.min(cell + COLUMNS, size(section) - 1);
      else [section, cell] = [section + 1, Math.min(cell % COLUMNS, size(section + 1) - 1)];
    } else {
      if (cell >= COLUMNS) cell -= COLUMNS;
      else {
        const above = size(section - 1);
        const lastRow = Math.floor((above - 1) / COLUMNS) * COLUMNS;
        [section, cell] = [section - 1, Math.min(lastRow + (cell % COLUMNS), above - 1)];
      }
    }
    if (section >= 0 && cell >= 0 && cell < size(section)) show({ section, cell });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      pick(active);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp" || ((e.key === "ArrowLeft" || e.key === "ArrowRight") && spot)) {
      // Left and right belong to the text until the highlight has been taken into the grid.
      e.preventDefault();
      move(e.key);
    }
  };

  const jumpTo = (id: string) => {
    setQuery("");
    setSpot(null);
    setCurrent(id);
    // After the search results, if there were any, have made way for the categories.
    requestAnimationFrame(() => {
      const box = scroller.current;
      const target = box?.querySelector<HTMLElement>(`[data-section="${id}"]`);
      if (box && target) box.scrollTop = target.offsetTop;
    });
    search.current?.focus();
  };

  const onScroll = () => {
    const box = scroller.current;
    if (!box || found) return;
    let id = browse[0]?.id;
    for (const el of box.querySelectorAll<HTMLElement>("[data-section]")) if (el.offsetTop <= box.scrollTop + CELL) id = el.dataset.section;
    if (id && id !== current) setCurrent(id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1.5 px-2.5 pb-2 pt-2.5">
        <Label className="relative block min-w-0 flex-1">
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <Input variant="plain"
            ref={search}
            type="text"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            aria-label="Search emoji"
            placeholder="Search emoji"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSpot(null);
              if (scroller.current) scroller.current.scrollTop = 0;
            }}
            onKeyDown={onKeyDown}
            className="h-9 w-full rounded-md border-0 bg-surface py-0 pl-9 pr-3 text-sm text-text outline-none placeholder:text-text-muted"
          />
        </Label>
        {set && (
          <TonePicker
            set={set}
            tone={tone}
            onTone={(next) => {
              setTone(next);
              saveTone(next);
              search.current?.focus();
            }}
          />
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Emoji categories" className="flex w-11 shrink-0 flex-col items-center overflow-y-auto pb-1.5 [scrollbar-width:none]">
          {browse.map((s) => (
            <Button variant="plain"
              key={s.id}
              type="button"
              aria-label={s.label}
              title={s.label}
              aria-current={(!found && s.id === current) || undefined}
              onClick={() => jumpTo(s.id)}
              className="grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-hover hover:text-text aria-[current]:bg-active aria-[current]:text-text"
            >
              {s.icon}
            </Button>
          ))}
        </nav>
        <div
          ref={scroller}
          onScroll={onScroll}
          onPointerMove={(e) => {
            const next = cellAt(e.target);
            if (next && (next.section !== spot?.section || next.cell !== spot.cell)) setSpot(next);
          }}
          onClick={(e) => {
            const chosen = cellAt(e.target);
            if (chosen) pick(sections[chosen.section]?.cells[chosen.cell]);
          }}
          className="relative min-w-0 flex-1 overflow-y-auto overflow-x-hidden pr-1"
        >
          {failed ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-text-tertiary">
              <p className="m-0">Couldn&apos;t load the emoji.</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setFailed(false);
                  setAttempt((n) => n + 1);
                }}
              >
                Try again
              </Button>
            </div>
          ) : !set ? (
            <GridSkeleton />
          ) : found?.[0]?.cells.length === 0 ? (
            <NoMatch what="emoji" query={needle} />
          ) : (
            sections.map((section, i) => <SectionGrid key={section.id} section={section} sheet={set.sheet} tone={tone} active={at?.section === i ? at.cell : null} />)
          )}
        </div>
      </div>

      {/* What the highlight is on, large enough to tell two alike apart, with the name to type for it. */}
      <div className="flex h-12 shrink-0 items-center gap-2.5 bg-surface-tertiary/50 px-3.5 text-sm">
        {active && set ? (
          <>
            <Picture cell={active} tone={tone} sheet={set.sheet} className="size-7 shrink-0" />
            <span className="min-w-0 truncate font-medium text-text">{active.code}</span>
          </>
        ) : (
          <>
            <img src={fishUrl("happy", "coral")} alt="" draggable={false} className="size-7 shrink-0" />
            <span className="text-text-muted">Pick an emoji</span>
          </>
        )}
      </div>
    </div>
  );
}
