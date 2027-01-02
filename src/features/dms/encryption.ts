import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createLogger } from "../../lib/logger";
import { useServerInfo } from "../server/hooks";
import { useMyProfile } from "../users/hooks";
import { loadDevice } from "./crypto/device";
import { accountOf, addAgain, EncryptionError, loadDevices, registerDevice, type ConversationDevices } from "./crypto/session";
import { conversationNumber, standing, trust, type ConversationTrust, type KnownDevices, type Standing } from "./crypto/trust";
import { dmKeys } from "./keys";

const log = createLogger("dm-crypto");

/** Tells the server about this device once it is known who is signed in, so that messages are encrypted for it from then on. */
export function useRegisterDevice(): void {
  const { data: me } = useMyProfile();
  const { data: server } = useServerInfo();
  const queryClient = useQueryClient();
  const userId = me?.user_id;
  const encrypts = server?.encrypted_direct_messages === true;
  useEffect(() => {
    if (!userId || !encrypts) return;
    const account = accountOf(userId);
    loadDevice(account)
      .then((device) => registerDevice(account, device))
      .then(() => queryClient.invalidateQueries({ queryKey: ["dms", "devices"] }))
      .catch((error: unknown) => log.warn("couldn't register this device for encrypted messages", error));
  }, [userId, encrypts, queryClient]);
}

export type DmEncryption =
  /** The signed-in server is too old to carry encrypted messages. */
  | { status: "unsupported" }
  | { status: "loading" }
  /** The devices could not be asked for, so nothing can be sent. */
  | { status: "failed"; message: string; retry: () => void }
  | {
      status: Standing;
      devices: ConversationDevices;
      known: ConversationTrust;
      mine: KnownDevices;
      verified: boolean;
      /** You chose to write unencrypted, as they have never had an app that can read encrypted messages. */
      plain: boolean;
      writePlain: () => void;
      /** The safety numbers match. Also how a device added since is accepted. */
      markVerified: () => void;
      /** Go on without comparing again. */
      acceptUnverified: () => void;
      acknowledge: () => void;
      acknowledgeMine: () => void;
      /** Puts this device back on the account's list. */
      addAgain: () => Promise<void>;
    };

/** Whether nothing may be written until something is settled, which `EncryptionNotice` then says in place of the composer. */
export const isHeld = (encryption: DmEncryption): boolean =>
  encryption.status === "failed" || encryption.status === "held" || encryption.status === "gone" || (encryption.status === "never" && !encryption.plain);

/** Whether what you write to `peer` is encrypted, and what stands in the way. */
export function useDmEncryption(conversationId: string, peer: string, enabled = true): DmEncryption {
  const queryClient = useQueryClient();
  const { data: me } = useMyProfile();
  const { data: server } = useServerInfo();
  const encrypts = server?.encrypted_direct_messages === true;
  const account = me ? accountOf(me.user_id) : "";
  const { data, error, refetch } = useQuery({
    queryKey: dmKeys.devices(peer),
    queryFn: () => loadDevices(queryClient, peer),
    enabled: enabled && encrypts && !!me && peer.length > 0,
    staleTime: 20_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  const known = useSyncExternalStore(
    trust.subscribe,
    useCallback(() => (account ? trust.conversation(account, conversationId) : undefined), [account, conversationId]),
  );
  const mine = useSyncExternalStore(
    trust.subscribe,
    useCallback(() => (account ? trust.me(account) : undefined), [account]),
  );

  if (server && !encrypts) return { status: "unsupported" };
  if (!data) {
    if (!error) return { status: "loading" };
    return { status: "failed", message: error instanceof EncryptionError ? error.message : "Couldn't ask which devices to encrypt for.", retry: () => void refetch() };
  }
  if (!known || !mine) return { status: "loading" };
  if (data.conversationId !== conversationId) return { status: "failed", message: "Your server gave the keys of another conversation.", retry: () => void refetch() };

  const ids = [...data.mine, ...data.theirs].map((d) => d.keyId);
  const change = (patch: Parameters<typeof trust.change>[2]) => trust.change(account, conversationId, patch);
  const status = standing(
    known,
    data.mine.map((d) => d.keyId),
    data.theirs.map((d) => d.keyId),
  );
  return {
    status,
    devices: data,
    known,
    mine,
    verified: status === "on" && known.verified !== undefined,
    plain: known.plain === true,
    writePlain: () => change({ plain: true }),
    markVerified: () => change({ verified: ids, news: [] }),
    acceptUnverified: () => change({ verified: undefined, news: [] }),
    acknowledge: () => change({ news: [] }),
    acknowledgeMine: () => trust.acknowledgeMine(account),
    addAgain: () => addAgain(queryClient),
  };
}

/** The safety number of a conversation, for both people to compare. */
export function useConversationNumber(devices: ConversationDevices | undefined): string | undefined {
  const mine = devices?.mine.map((d) => d.keyId) ?? [];
  const theirs = devices?.theirs.map((d) => d.keyId) ?? [];
  const { data } = useQuery({
    queryKey: ["dms", "safety-number", devices?.conversationId, mine.join(), theirs.join()] as const,
    queryFn: () => conversationNumber(devices!.conversationId, mine, theirs),
    enabled: theirs.length > 0,
    staleTime: Infinity,
  });
  return data;
}
