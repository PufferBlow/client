import { queryOptions, useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { homeOf, listAccounts, listMemberships, type Account } from "../../services/accounts";
import { api } from "../../services/api";
import { getActiveAccountId } from "../../services/auth";
import { getApiUrl } from "../../services/instance";
import { fetchInstancePreview } from "../instance/preview";
import type { Channel } from "./types";

/** The servers beside the open one: your own (when a joined one is open) and the ones joined with your account. */
export function serversBeside(): Account[] {
  const activeId = getActiveAccountId();
  const active = listAccounts().find((a) => a.id === activeId);
  const home = active ? homeOf(active) : undefined;
  return [...(active?.membership && home ? [home] : []), ...listMemberships(home?.id ?? "__none__").filter((a) => a.id !== activeId)];
}

/** A server you are in, and the session to ask it with. */
export type ReachableServer = Account & { snapshot: NonNullable<Account["snapshot"]> };

/** Only the ones you are let into, and still signed in to. */
const reachable = (): ReachableServer[] => serversBeside().filter((a): a is ReachableServer => a.snapshot !== null && a.membership?.status !== "pending");

/** What another server lists for you. Its session is used as it is: only opening that server renews it. */
export async function channelsOf(server: ReachableServer): Promise<Channel[]> {
  const { channels } = await api.post<{ channels?: Channel[] }>(`${getApiUrl(server.instance)}/api/v1/channels/list/`, { json: { auth_token: server.snapshot.authToken } });
  return channels ?? [];
}

export interface OtherServer {
  account: ReachableServer;
  /** What the server calls itself in addresses (`name@host`) and in tags. */
  host: string;
  name: string;
}

const previewOptions = (server: ReachableServer) =>
  queryOptions({
    // Shared with the server list, which shows the same names.
    queryKey: ["instance-preview", server.instance.origin],
    queryFn: ({ signal }) => fetchInstancePreview(server.instance, signal),
    retry: false,
    staleTime: 5 * 60_000,
  });

/** The other servers you are in, by the address each gives itself. Asks nothing until `enabled`. */
export function useOtherServers(enabled: boolean): { servers: OtherServer[]; pending: boolean } {
  const accounts = enabled ? reachable() : [];
  return useQueries({
    queries: accounts.map(previewOptions),
    combine: (results) => ({
      servers: results.flatMap(({ data }, i) => {
        const account = accounts[i];
        return account && data ? [{ account, host: data.server_id.toLowerCase(), name: data.server_name }] : [];
      }),
      pending: results.some((r) => r.isPending),
    }),
  });
}

/** The channels you see on each of `servers`, by host. A server that could not be asked has none here. */
export function useChannelsOf(servers: readonly OtherServer[]): ReadonlyMap<string, readonly Channel[]> {
  const lists = useQueries({
    queries: servers.map(({ account }) => ({ queryKey: ["channels", "elsewhere", account.id], queryFn: () => channelsOf(account), retry: false, staleTime: 60_000 })),
    combine: (results) => results.map((r) => r.data),
  });
  return useMemo(() => new Map(servers.flatMap(({ host }, i) => (lists[i] ? [[host, lists[i]] as const] : []))), [servers, lists]);
}
