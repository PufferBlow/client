import { useQueries, useQuery } from "@tanstack/react-query";
import { renewedToken } from "../../services/accounts";
import { api, ApiError } from "../../services/api";
import { authed } from "../../services/authed";
import { getApiUrl } from "../../services/instance";
import { previewOptions, reachable, type ReachableServer } from "../channels/otherServers";
import { useServerInfo } from "../server/hooks";
import type { ServerInfo } from "../server/types";
import { kindOf, type CatalogItem } from "./api";

/**
 * Stickers of the other servers someone is on, to send in a channel or a direct message of the open one. The open server
 * decides which it takes there (asking the other person's server too, if they are on another one); the sticker's own
 * server gives a pass for it, which the open one redeems for a copy of the picture.
 */

type Reason = "role" | "channel" | "server" | "recipient";

/** Where stickers are about to be sent. `peer` is how the API addresses the person, `theirHost` their server if it is another. */
export type StickerPlace = { channelId: string } | { peer: string; theirHost?: string };

/** Where a sticker that is not the open server's comes from. */
export interface StickerOrigin {
  account: ReachableServer;
  host: string;
  name: string;
}

export interface OutsideStickers {
  account: ReachableServer;
  name: string;
  info?: ServerInfo;
  items: CatalogItem[];
  pending: boolean;
  /** Why none of them can be sent here; not set when they can. */
  blocked?: string;
}

const STICKERS = "/api/v1/stickers";

async function stickersOf(server: ReachableServer): Promise<CatalogItem[]> {
  const token = await renewedToken(server);
  const { stickers } = await api.get<{ stickers?: CatalogItem[] }>(`${getApiUrl(server.instance)}${STICKERS}`, { headers: { Authorization: `Bearer ${token}` } });
  return (stickers ?? []).filter((item) => kindOf(item) === "sticker" && item.is_active);
}

type Answers = Record<string, { allowed: boolean; reason: Reason | null }>;

/** What the open server says about stickers from `hosts` in this place; "old" if it can't take any there yet. */
async function askAbout(place: StickerPlace, hosts: readonly string[]): Promise<Answers | "old"> {
  try {
    const { servers } = await authed.query<{ servers: Answers }>("GET", `${STICKERS}/outside`, {
      query: { ...("peer" in place ? { peer: place.peer } : { channel_id: place.channelId }), servers: hosts.join(",") },
    });
    return servers;
  } catch (error) {
    // 422: it knows of channels only.
    if (error instanceof ApiError && (error.status === 405 || error.status === 422 || (error.status === 404 && error.code !== "channels.not_found"))) return "old";
    throw error;
  }
}

const words = (reason: Reason | null, here: string, there: string, theirs: string) =>
  reason === "role"
    ? "Your role here can't send stickers from other servers."
    : reason === "channel"
      ? `This channel only takes ${here}'s own stickers.`
      : reason === "recipient"
        ? `${theirs} doesn't take stickers from ${there}.`
        : `${here} doesn't take stickers from ${there}.`;

/**
 * The stickers of every other server you are on, and whether they can be sent in `place`. Nothing is asked without one.
 * `ownBlocked` is why even the open server's own can't be: the other person's server may not take files from it.
 */
export function useOutsideStickers(place: StickerPlace | undefined): { others: OutsideStickers[]; ownBlocked?: string } {
  const accounts = place ? reachable() : [];
  const theirHost = place && "peer" in place ? place.theirHost : undefined;
  const { data: here } = useServerInfo();
  const previews = useQueries({ queries: accounts.map(previewOptions) });
  const catalogs = useQueries({
    queries: accounts.map((account) => ({ queryKey: ["catalog", "elsewhere", account.id], queryFn: () => stickersOf(account), retry: false, staleTime: 5 * 60_000 })),
  });
  const ownHost = theirHost ? here?.server_id.toLowerCase() : undefined;
  const hosts = [...(ownHost ? [ownHost] : []), ...previews.flatMap(({ data }) => (data ? [data.server_id.toLowerCase()] : []))];
  // Asked again each time the picker opens: a role or a channel can have changed since.
  const answers = useQuery({
    queryKey: ["catalog", "outside", place, hosts],
    queryFn: () => askAbout(place!, hosts),
    enabled: place !== undefined && hosts.length > 0 && previews.every((p) => !p.isPending),
    retry: false,
    staleTime: 0,
  });

  const hereName = here?.server_name ?? "This server";
  const theirs = theirHost ?? hereName;
  const own = ownHost && answers.data && answers.data !== "old" ? answers.data[ownHost] : undefined;
  const others = accounts.map((account, i) => {
    const info = previews[i]?.data;
    const catalog = catalogs[i];
    const name = info?.server_name ?? account.membership?.serverName ?? account.instance.raw;
    const answer = answers.data;
    let blocked: string | undefined;
    if (previews[i]?.isError) blocked = `${name} can't be reached right now.`;
    else if (catalog?.isError)
      blocked = catalog.error instanceof ApiError && catalog.error.status === 401 ? `Your sign-in on ${name} has run out. Open it to sign in again.` : `Couldn't load ${name}'s stickers.`;
    else if (answer === "old") blocked = `${hereName} needs an update before it can take these.`;
    else if (answers.isError) blocked = `Couldn't check whether ${hereName} takes these.`;
    else if (answer && info) {
      const said = answer[info.server_id.toLowerCase()];
      if (!said?.allowed) blocked = words(said?.reason ?? null, hereName, name, theirs);
    }
    return {
      account,
      name,
      info,
      items: catalog?.data ?? [],
      pending: !blocked && Boolean(previews[i]?.isPending || catalog?.isPending || answers.isPending),
      blocked,
    };
  });
  return { others, ownBlocked: own?.reason === "recipient" ? words("recipient", hereName, hereName, theirs) : undefined };
}

/** Why the open server would refuse this one sticker because of the kind of picture it is, if it would. */
export function typeRefusal(item: Pick<CatalogItem, "filename">, here: Pick<ServerInfo, "server_name" | "allowed_sticker_types"> | undefined): string | undefined {
  const type = item.filename.split(".").pop()?.toLowerCase() ?? "";
  const allowed = here?.allowed_sticker_types?.map((t) => t.toLowerCase());
  if (!allowed?.length || allowed.includes("*") || allowed.includes(type)) return undefined;
  if (/^jpe?g$/.test(type) && allowed.some((t) => /^jpe?g$/.test(t))) return undefined;
  return `${here?.server_name ?? "This server"} doesn't take ${type.toUpperCase()} stickers.`;
}

/** Ask a sticker's own server for a pass to send it on the open one. */
export async function passFor(stickerId: string, origin: StickerOrigin, hereHost: string): Promise<string> {
  const token = await renewedToken(origin.account);
  try {
    const answer = await api.post<{ pass: string }>(`${getApiUrl(origin.account.instance)}${STICKERS}/${encodeURIComponent(stickerId)}/pass`, {
      json: { server: hereHost },
      headers: { Authorization: `Bearer ${token}` },
    });
    return answer.pass;
  } catch (error) {
    // Without the route at all, rather than without the sticker.
    if (error instanceof ApiError && error.status === 404 && error.code !== "stickers.not_available") throw new Error(`${origin.name} needs an update before its stickers can go to other servers.`);
    throw error;
  }
}
