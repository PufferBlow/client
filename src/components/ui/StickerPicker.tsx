import { useMemo, useRef, useState, type ReactNode } from "react";
import { Lock, Search } from "lucide-react";
import { kindOf, type CatalogItem } from "../../features/catalog/api";
import { catalogSrc, useCatalog } from "../../features/catalog/hooks";
import { typeRefusal, useOutsideStickers, type StickerOrigin, type StickerPlace } from "../../features/catalog/outside";
import { previewAssetUrl } from "../../features/instance/preview";
import { useServerInfo } from "../../features/server/hooks";
import { useServerAppearance } from "../../features/server/look";
import { serverLookOf } from "../../lib/serverLook";
import { EmptyState, Skeleton, Button, Input, Label, SpaceIcon } from "@pufferblow/spines";
import { NoMatch } from "./NoMatch";

const GRID = "grid grid-cols-4 gap-1";

interface Group {
  id: string;
  name: string;
  icon: (size: number) => ReactNode;
  items: CatalogItem[];
  pending: boolean;
  /** Why none of them can be sent here. */
  blocked?: string;
  src: (item: CatalogItem) => string | undefined;
  /** Why just this one can't be. */
  refusal?: (item: CatalogItem) => string | undefined;
  /** Not set for the open server's own. */
  from?: StickerOrigin;
}

/**
 * Stickers to pick from, by the server they belong to: the open one first, then the others you are on. Those that can't
 * be sent in this place are greyed out, and say why. Without a place (reacting), only the open server's are there.
 */
export function StickerPicker({ onPick, place }: { onPick: (item: CatalogItem, from?: StickerOrigin) => void; place?: StickerPlace }) {
  const { data, isPending, error, refetch } = useCatalog();
  const { data: here } = useServerInfo();
  const appearance = useServerAppearance();
  const { others, ownBlocked } = useOutsideStickers(place);
  const [query, setQuery] = useState("");
  const scroller = useRef<HTMLDivElement>(null);

  const own = useMemo(() => (data ?? []).filter((item) => kindOf(item) === "sticker" && item.is_active), [data]);
  const groups: Group[] = [
    {
      id: "here",
      name: here?.server_name ?? "This server",
      icon: (size) => <SpaceIcon id={appearance.id} name={here?.server_name ?? ""} src={appearance.avatar} look={appearance.look.icon} size={size} radius={size / 4} />,
      items: own,
      pending: isPending,
      blocked: ownBlocked,
      src: catalogSrc,
    },
    ...others.map(({ account, name, info, items, pending, blocked }): Group => {
      const id = info?.server_id ?? account.instance.raw;
      const avatar = info?.avatar_kind === "image" ? previewAssetUrl(account.instance, info.avatar_url) : undefined;
      return {
        id: account.id,
        name,
        icon: (size) => <SpaceIcon id={id} name={name} src={avatar} look={serverLookOf(id, info?.look).icon} size={size} radius={size / 4} />,
        items,
        pending,
        blocked,
        src: (item) => previewAssetUrl(account.instance, item.sticker_url),
        refusal: (item) => typeRefusal(item, here),
        from: { account, host: id.toLowerCase(), name },
      };
    }),
  ];

  const q = query.trim().toLowerCase();
  const shown = groups
    .map((group) => ({ ...group, items: q ? group.items.filter((i) => i.display_name.toLowerCase().includes(q)) : group.items }))
    // A server with nothing to show is left out, unless it is still loading or there is a problem to tell.
    .filter((group) => group.items.length > 0 || (!q && (group.pending || (group.id === "here" ? Boolean(error) : Boolean(group.blocked)))));

  let body;
  if (shown.length > 0)
    body = shown.map((group) => (
      <GroupSection key={group.id} group={group} titled={groups.length > 1 || Boolean(ownBlocked)} onPick={onPick}>
        {group.id === "here" && error && (
          <div className="flex items-center gap-3 px-1 py-3 text-sm text-text-tertiary">
            <p className="m-0">Couldn&apos;t load the stickers.</p>
            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
              Try again
            </Button>
          </div>
        )}
      </GroupSection>
    ));
  else if (q && groups.some((group) => group.items.length > 0)) body = <NoMatch what="sticker" query={query.trim()} />;
  else
    body = (
      <div className="grid h-full place-items-center">
        <EmptyState title="No stickers yet" description="Whoever runs this server can add them in the control panel." />
      </div>
    );

  const jumpTo = (id: string) => {
    setQuery("");
    // After the search results, if there were any, have made way for every server.
    requestAnimationFrame(() => {
      const box = scroller.current;
      const target = [...(box?.querySelectorAll<HTMLElement>("[data-server]") ?? [])].find((el) => el.dataset.server === id);
      if (box && target) box.scrollTop = target.offsetTop;
    });
  };

  return (
    <div className="flex h-full flex-col gap-2 pt-2.5">
      <Label className="relative mx-2.5 block">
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
      <div className="flex min-h-0 flex-1">
        {groups.length > 1 && (
          <nav aria-label="Servers with stickers" className="flex w-11 shrink-0 flex-col items-center gap-1 overflow-y-auto pb-1.5 [scrollbar-width:none]">
            {groups
              .filter((group) => group.items.length > 0 || group.blocked)
              .map((group) => (
                <Button variant="plain"
                  key={group.id}
                  type="button"
                  aria-label={group.name}
                  title={group.name}
                  onClick={() => jumpTo(group.id)}
                  className={`grid size-8 shrink-0 place-items-center rounded-md hover:bg-hover ${group.blocked ? "opacity-40 grayscale" : ""}`}
                >
                  {group.icon(22)}
                </Button>
              ))}
          </nav>
        )}
        <div ref={scroller} className={`relative min-w-0 flex-1 overflow-y-auto pb-2.5 pr-2.5 ${groups.length > 1 ? "" : "pl-2.5"}`}>
          {body}
        </div>
      </div>
    </div>
  );
}

function GroupSection({ group, titled, onPick, children }: { group: Group; titled: boolean; onPick: (item: CatalogItem, from?: StickerOrigin) => void; children?: ReactNode }) {
  const { blocked } = group;
  return (
    <section aria-label={group.name} data-server={group.id} className="pb-3">
      {titled && (
        <h3 className="sticky top-0 z-10 m-0 flex items-center gap-2 bg-surface-secondary px-1 py-1.5 text-xs font-semibold text-text-secondary">
          <span className={`grid shrink-0 ${blocked ? "opacity-40 grayscale" : ""}`}>{group.icon(18)}</span>
          <span className={`min-w-0 truncate ${blocked ? "text-text-muted" : ""}`}>{group.name}</span>
          {blocked && <Lock size={12} aria-hidden="true" className="shrink-0 text-text-muted" />}
        </h3>
      )}
      {blocked && (
        <p className="m-0 px-1 pb-2 text-xs text-text-tertiary">{blocked}</p>
      )}
      {children}
      {group.pending ? (
        <div aria-hidden="true" className={GRID}>
          {Array.from({ length: titled ? 4 : 12 }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-lg" />
          ))}
        </div>
      ) : (
        <div className={GRID}>
          {group.items.map((item) => {
            const why = blocked ?? group.refusal?.(item);
            return (
              <Button variant="plain"
                key={item.sticker_id}
                type="button"
                title={why ? `${item.display_name}. ${why}` : item.display_name}
                aria-label={item.display_name}
                // Still reachable with the keyboard, so that the reason can be read.
                aria-disabled={why ? true : undefined}
                aria-description={why}
                onClick={() => !why && onPick(item, group.from)}
                className={`grid aspect-square place-items-center rounded-lg border-0 bg-transparent p-2 focus-visible:bg-active ${why ? "cursor-not-allowed" : "cursor-pointer hover:bg-active"}`}
              >
                <img src={group.src(item)} alt="" loading="lazy" draggable={false} className={`size-full object-contain ${why ? "opacity-35 grayscale" : ""}`} />
              </Button>
            );
          })}
        </div>
      )}
    </section>
  );
}
