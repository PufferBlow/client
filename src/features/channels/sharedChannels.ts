import { useQueries } from "@tanstack/react-query";
import { renewedToken } from "../../services/accounts";
import { api } from "../../services/api";
import { authed } from "../../services/authed";
import { getApiUrl } from "../../services/instance";
import { taggable, type Taggable } from "../../lib/channelTags";
import { useServerInfo } from "../server/hooks";
import { useOtherServers, type OtherServer } from "./otherServers";
import { hasText, type Channel } from "./types";

type Shared = Pick<Channel, "channel_id" | "channel_name" | "channel_type" | "is_private">;

const PATH = "/api/v1/channels/shared";

/** The channels of a server that you and `person` (`name@host`) can both see; of the open server when none is given. */
async function sharedChannels(person: string, server?: OtherServer): Promise<Shared[]> {
  const { channels } = server
    ? await api.get<{ channels?: Shared[] }>(`${getApiUrl(server.account.instance)}${PATH}`, {
        query: { person },
        headers: { Authorization: `Bearer ${await renewedToken(server.account)}` },
      })
    : await authed.query<{ channels?: Shared[] }>("GET", PATH, { query: { person } });
  return channels ?? [];
}

/**
 * The channels a direct message to `person` can tag: those you can both see, on every server you are both in. Asks
 * nothing until `enabled`, since asking tells each of your servers whom you are writing to.
 */
export function useSharedChannels(person: string | undefined, enabled: boolean): Taggable[] {
  const on = enabled && person !== undefined;
  const { data: here } = useServerInfo();
  const { servers } = useOtherServers(on);
  const places = on && here ? [{ host: here.server_id.toLowerCase(), name: here.server_name, server: undefined }, ...servers.map((server) => ({ host: server.host, name: server.name, server }))] : [];
  return useQueries({
    queries: places.map(({ host, server }) => ({
      queryKey: ["channels", "shared", person, host],
      queryFn: () => sharedChannels(person!, server),
      // An older server can't say, so nothing of it is offered.
      retry: false,
      staleTime: 60_000,
    })),
    combine: (results) => results.flatMap(({ data }, i) => (data ?? []).filter(hasText).map((channel) => taggable(channel, places[i]))),
  });
}
