import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authed } from "../../services/authed";
import type { CommandOption } from "../bots/slash";

/** The server's bots, for its owner: who they are, what they may do, which commands they offer, and ending them. */

export const BOT_SCOPES = [
  { id: "send_messages", label: "Send messages", hint: "Write, react and answer slash commands. Without it the bot only reads." },
  { id: "view_private_channels", label: "See private channels", hint: "Read every private channel, as well as the public ones. Never direct messages." },
] as const;

export interface BotCommand {
  name: string;
  description: string;
  options: CommandOption[];
  /** Off means people are not offered it, whatever the bot's program says. */
  enabled: boolean;
}

export interface Bot {
  bot_id: string;
  name: string;
  scopes: string[];
  enabled: boolean;
  revoked: boolean;
  /** Left out, like `commands`, by a server that can't change a bot once it is made. */
  online?: boolean;
  /** What it registered the last time it connected. */
  commands?: BotCommand[];
  created_at: string | null;
}

const BOTS = "/api/v1/bots";
const KEY = ["admin", "bots"] as const;

export interface BotChanges {
  name?: string;
  scopes?: string[];
  /** Command name to whether people can use it. */
  commands?: Record<string, boolean>;
}

const at = (id: string) => `${BOTS}/${encodeURIComponent(id)}`;

/** Asked again now and then: a bot comes online, and brings its commands, without telling this app. */
export function useBots() {
  return useQuery({ queryKey: KEY, queryFn: async () => (await authed.query<{ bots: Bot[] }>("GET", BOTS)).bots, staleTime: 15_000, refetchInterval: 15_000 });
}

export function useBotAdmin() {
  const client = useQueryClient();
  const onSuccess = () => client.invalidateQueries({ queryKey: KEY });
  return {
    /** Resolves with the token, which the server gives out this once. */
    create: useMutation({
      mutationFn: async (input: { name: string; scopes: string[] }) => (await authed.body<{ token: string }>("POST", BOTS, { ...input })).token,
      onSuccess,
    }),
    update: useMutation({ mutationFn: ({ id, ...changes }: BotChanges & { id: string }) => authed.body<unknown>("PATCH", at(id), { ...changes }), onSuccess }),
    /** Resolves with the new token; the one before it has stopped working. */
    replaceToken: useMutation({ mutationFn: async (id: string) => (await authed.body<{ token: string }>("POST", `${at(id)}/token`)).token, onSuccess }),
    revoke: useMutation({ mutationFn: (id: string) => authed.query<unknown>("DELETE", at(id)), onSuccess }),
  };
}
