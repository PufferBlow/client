import { useState } from "react";
import { Search } from "lucide-react";
import { kindOf, type CatalogItem } from "../../features/catalog/api";
import { catalogSrc, useCatalog } from "../../features/catalog/hooks";
import { EmptyState, Skeleton, Button, Input, Label } from "@pufferblow/spines";
import { NoMatch } from "./NoMatch";

const GRID = "grid grid-cols-4 gap-1";

/** The server's stickers as a grid to pick from, animated ones playing. A tab of the emoji picker. */
export function StickerPicker({ onPick }: { onPick: (item: CatalogItem) => void }) {
  const { data, isPending, error, refetch } = useCatalog();
  const [query, setQuery] = useState("");

  const items = (data ?? []).filter((item) => kindOf(item) === "sticker" && item.is_active);
  const q = query.trim().toLowerCase();
  const shown = q ? items.filter((i) => i.display_name.toLowerCase().includes(q)) : items;

  let body;
  if (isPending)
    body = (
      <div aria-hidden="true" className={GRID}>
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="aspect-square rounded-lg" />
        ))}
      </div>
    );
  else if (error)
    body = (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-text-tertiary">
        <p className="m-0">Couldn&apos;t load the stickers.</p>
        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
          Try again
        </Button>
      </div>
    );
  else if (items.length === 0)
    body = (
      <div className="grid h-full place-items-center">
        <EmptyState title="No stickers yet" description="Whoever runs this server can add them in the control panel." />
      </div>
    );
  else if (shown.length === 0) body = <NoMatch what="sticker" query={query.trim()} />;
  else
    body = (
      <div className={GRID}>
        {shown.map((item) => (
          <Button variant="plain"
            key={item.sticker_id}
            type="button"
            title={item.display_name}
            aria-label={item.display_name}
            onClick={() => onPick(item)}
            className="grid aspect-square cursor-pointer place-items-center rounded-lg border-0 bg-transparent p-2 hover:bg-active focus-visible:bg-active"
          >
            <img src={catalogSrc(item)} alt="" loading="lazy" draggable={false} className="size-full object-contain" />
          </Button>
        ))}
      </div>
    );

  return (
    <div className="flex h-full flex-col gap-2 px-2.5 pt-2.5">
      <Label className="relative block">
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
        <Input variant="plain"
          type="text"
          autoFocus
          autoComplete="off"
          aria-label="Search stickers"
          placeholder="Search stickers"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-9 w-full rounded-md border-0 bg-surface py-0 pl-9 pr-3 text-sm text-text outline-none placeholder:text-text-muted"
        />
      </Label>
      <div className="min-h-0 flex-1 overflow-y-auto pb-2.5">{body}</div>
    </div>
  );
}
