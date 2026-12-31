import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { ChannelTagsContext, type ChannelTags, type TaggedChannel, type TagReading } from "../../lib/channelTags";
import { showToast } from "../../lib/toast";
import { switchAccount } from "../../services/accounts";
import { useServerInfo } from "../server/hooks";
import { useChannels } from "./hooks";
import { useChannelsOf, useOtherServers } from "./otherServers";
import type { Channel } from "./types";

const seen = (c: Channel): TaggedChannel => ({ id: c.channel_id, name: c.channel_name, type: c.channel_type, isPrivate: c.is_private });

const pathTo = (id: string) => `/dashboard/channels/${encodeURIComponent(id)}`;

/**
 * Reads channel tags with the reader's own channel lists: this server's, and those of the other servers they are in
 * once a message names one of them.
 */
export function ChannelTagsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { data: here } = useServerInfo();
  const { data: channels } = useChannels();
  const ourHost = here?.server_id.toLowerCase();
  const [wanted, setWanted] = useState<ReadonlySet<string>>(new Set());
  const want = useCallback((hosts: readonly string[]) => setWanted((had) => (hosts.every((h) => had.has(h)) ? had : new Set([...had, ...hosts]))), []);

  const elsewhere = ourHost !== undefined && [...wanted].some((host) => host !== ourHost);
  const { servers, pending } = useOtherServers(elsewhere);
  const asked = useMemo(() => servers.filter((s) => wanted.has(s.host)), [servers, wanted]);
  const lists = useChannelsOf(asked);

  const value = useMemo<ChannelTags>(() => {
    const isHere = (host: string | undefined) => host === undefined || host === ourHost;
    const read: ChannelTags["read"] = ({ id, host }): TagReading => {
      const server = isHere(host) ? undefined : servers.find((s) => s.host === host);
      const name = isHere(host) ? here?.server_name : server?.name;
      const said = name === undefined ? {} : { server: name };
      // Until the servers have said what they are called, one that is not found may still turn up.
      if (!isHere(host) && !server) return { status: ourHost === undefined || pending || !elsewhere ? "unknown" : "hidden" };
      const list = isHere(host) ? channels : lists.get(host!);
      if (!list) return { ...said, status: "unknown" };
      const channel = list.find((c) => c.channel_id === id);
      return channel ? { ...said, status: "seen", channel: seen(channel) } : { ...said, status: "hidden" };
    };
    const open: ChannelTags["open"] = ({ id, host }) => {
      if (isHere(host)) return void navigate(pathTo(id));
      const server = servers.find((s) => s.host === host);
      if (!server) return;
      // Another server is another session: opening it starts the app over there, as the server list does.
      void switchAccount(server.account.id).then((switched) => {
        if (switched) window.location.assign(pathTo(id));
        else showToast(`Couldn't open ${server.name}. Sign in to it again.`, "error");
      });
    };
    return { read, want, open };
  }, [here?.server_name, ourHost, channels, servers, pending, elsewhere, lists, navigate, want]);

  return <ChannelTagsContext.Provider value={value}>{children}</ChannelTagsContext.Provider>;
}
