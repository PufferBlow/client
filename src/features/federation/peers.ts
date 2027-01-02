import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authed } from "../../services/authed";

const FEDERATION = "/api/v1/federation";

export type PeerStatus = "federating" | "pending" | "limited" | "blocked";
export type FederationMode = "open" | "allowlist" | "closed";
export type PolicyKey = "media" | "voice" | "discover";
/** Who may read this instance's block list. */
export type BlocklistSharing = "private" | "federating" | "public";

export const PEER_STATUSES: readonly PeerStatus[] = ["federating", "pending", "limited", "blocked"];
export const FEDERATION_MODES: readonly FederationMode[] = ["open", "allowlist", "closed"];

/** Why an instance is blocked: a fixed list, so that block lists can be compared. The server says which it takes. */
const BLOCK_REASONS: Readonly<Record<string, string>> = {
  spam: "Spam",
  harassment: "Harassment",
  hate_speech: "Hate speech",
  illegal_content: "Illegal content",
  malware_or_phishing: "Malware or phishing",
  impersonation: "Impersonation",
  ban_evasion: "Getting around a ban",
  suspicious_activity: "Suspicious activity",
  other: "Something else",
};
export const blockReasonLabel = (reason: string): string => BLOCK_REASONS[reason] ?? reason.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const BLOCK_NOTE_MAX = 500;

/** What goes with a block. The note is for the owner's own eyes, and has to explain `other`. */
export interface BlockWhy {
  reasons: string[];
  note?: string;
}

export interface Peer {
  host: string;
  status: PeerStatus;
  /** What is in force now: the status's defaults with anything set by hand on top. */
  policy: Record<PolicyKey, boolean>;
  software: string | null;
  version: string | null;
  users: number | null;
  follows: number;
  last_activity: string | null;
  last_delivery_at: string | null;
  last_delivery_ok: boolean | null;
  latency_ms: number | null;
  /** Set while it is blocked; a server from before reasons leaves them out. */
  block_reasons?: string[] | null;
  block_note?: string | null;
  blocked_at?: string | null;
  /** The instance whose block list the block was taken from. */
  adopted_from?: string | null;
}

/** One block on another instance's list: their word, not ours. */
export interface SharedBlock {
  host: string;
  reasons: string[];
  blocked_at: string | null;
}

export interface PeerList {
  mode: FederationMode;
  counts: Record<PeerStatus, number>;
  peers: Peer[];
  /** The reasons a block can be given. Empty on a server that does not ask for one. */
  block_reasons: string[];
  /** Absent on a server whose block list cannot be shared. */
  blocklist_sharing?: BlocklistSharing;
}

export interface ImportResult {
  added: string[];
  skipped: string[];
  invalid: string[];
}

export const peerKeys = { list: ["federation", "peers"] as const };

export async function listPeers(): Promise<PeerList> {
  const body = await authed.query<Partial<PeerList>>("GET", `${FEDERATION}/peers`);
  return {
    mode: body.mode ?? "open",
    counts: { federating: 0, pending: 0, limited: 0, blocked: 0, ...body.counts },
    peers: body.peers ?? [],
    block_reasons: body.block_reasons ?? [],
    blocklist_sharing: body.blocklist_sharing,
  };
}

/** Admins and the owner only: the server refuses everyone else. */
export function usePeers() {
  return useQuery({ queryKey: peerKeys.list, queryFn: listPeers, staleTime: 15_000, retry: false });
}

const hostPath = (host: string) => encodeURIComponent(host);

/** Whom `host` blocks, if it shows us. Nothing is blocked by looking. */
async function viewBlocklist(host: string): Promise<SharedBlock[]> {
  return (await authed.query<{ blocks: SharedBlock[] }>("GET", `${FEDERATION}/peers/${hostPath(host)}/blocklist`)).blocks;
}

/** Every change to the peers and the mode; each refreshes the list so the screen shows what the server decided. */
export function usePeerAdmin() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: peerKeys.list });

  const setMode = useMutation({ mutationFn: (mode: FederationMode) => authed.body("PUT", `${FEDERATION}/mode`, { mode }), onSuccess: refresh });
  const add = useMutation({
    mutationFn: (input: { host: string; status: PeerStatus } & Partial<BlockWhy>) => authed.body("POST", `${FEDERATION}/peers`, input),
    onSuccess: refresh,
  });
  const setStatus = useMutation({
    mutationFn: ({ host, ...change }: { host: string; status: PeerStatus } & Partial<BlockWhy>) => authed.body("PUT", `${FEDERATION}/peers/${hostPath(host)}/status`, change),
    onSuccess: refresh,
  });
  const setPolicy = useMutation({
    mutationFn: ({ host, policy }: { host: string; policy: Partial<Record<PolicyKey, boolean>> }) =>
      authed.body("PUT", `${FEDERATION}/peers/${hostPath(host)}/policy`, { policy }),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (host: string) => authed.query("DELETE", `${FEDERATION}/peers/${hostPath(host)}`), onSuccess: refresh });
  const checkNow = useMutation({
    mutationFn: async (host: string) => (await authed.body<{ found: boolean }>("POST", `${FEDERATION}/peers/${hostPath(host)}/refresh`)).found,
    onSuccess: refresh,
  });
  const importHosts = useMutation({
    mutationFn: (args: { hosts: string[]; status: PeerStatus } & Partial<BlockWhy>) => authed.body<ImportResult>("POST", `${FEDERATION}/peers/import`, args),
    onSuccess: refresh,
  });

  const setSharing = useMutation({
    mutationFn: (sharing: BlocklistSharing) => authed.body("PUT", `${FEDERATION}/blocklist-sharing`, { sharing }),
    onSuccess: refresh,
  });
  const view = useMutation({ mutationFn: viewBlocklist });
  const adopt = useMutation({
    mutationFn: (input: { source: string; blocks: Array<{ host: string; reasons: string[] }> }) =>
      authed.body<{ added: string[]; skipped: string[] }>("POST", `${FEDERATION}/peers/adopt`, input),
    onSuccess: refresh,
  });

  return { setMode, add, setStatus, setPolicy, remove, checkNow, importHosts, setSharing, view, adopt };
}

/** The bare host of whatever was typed or pasted: a URL, `Host:Port`, with a path or in capitals. */
export function peerHost(text: string): string {
  return text.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/[/?#].*$/, "").replace(/^.*@/, "").toLowerCase();
}

/** One host per line, or separated by commas or spaces; blank lines and `#` comments are ignored. */
export function parseHostList(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((word) => word.trim())
    .filter((word) => word && !word.startsWith("#"));
}
