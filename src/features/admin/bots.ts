import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authed } from "../../services/authed";

/** The server's bots, for its owner: who they are, what they may do, and ending them. */

export const BOT_SCOPES = [
  { id: "send_messages", label: "Send messages", hint: "Write, react and answer slash commands. Without it the bot only reads." },
  { id: "view_private_channels", label: "See private channels", hint: "Read the private channels you are in, as well as the public ones." },
] as const;
export type BotScope = (typeof BOT_SCOPES)[number]["id"];

export interface Bot {
  bot_id: string;
  name: string;
  scopes: string[];
  enabled: boolean;
  revoked: boolean;
  created_at: string | null;
}

const BOTS = "/api/v1/bots";
const KEY = ["admin", "bots"] as const;

export function useBots() {
  return useQuery({ queryKey: KEY, queryFn: async () => (await authed.query<{ bots: Bot[] }>("GET", BOTS)).bots, staleTime: 15_000 });
}

export function useBotAdmin() {
  const client = useQueryClient();
  const onSuccess = () => client.invalidateQueries({ queryKey: KEY });
  return {
    /** Resolves with the token, which the server gives out this once. */
    create: useMutation({
      mutationFn: async (input: { name: string; scopes: BotScope[] }) => (await authed.body<{ token: string }>("POST", BOTS, { ...input })).token,
      onSuccess,
    }),
    revoke: useMutation({ mutationFn: (id: string) => authed.query<unknown>("DELETE", `${BOTS}/${encodeURIComponent(id)}`), onSuccess }),
  };
}
