import type { QueryClient } from "@tanstack/react-query";
import { createLogger } from "../../../lib/logger";
import { authed } from "../../../services/authed";
import { getStoredInstance } from "../../../services/instance";
import type { Attachment, Encryption, Message, ReplyPreview } from "../../messages/types";
import { getServerInfo } from "../../server/api";
import { serverKeys } from "../../server/hooks";
import { getMyProfile } from "../../users/api";
import { userKeys } from "../../users/hooks";
import { dmKeys } from "../keys";
import { checkDevice, loadDevice, type Device, type DeviceKeys, type WireDevice } from "./device";
import { isSignedBy, openMessage, sealMessage, type MessageBody, type SealedFile, type SealedMessage } from "./envelope";
import { standing, trust, type Standing } from "./trust";

/**
 * End-to-end encryption of direct messages, for the signed-in account: whom a message is sealed for, and what a
 * sealed one says. The rest of the app deals in ordinary messages with an `encryption` field.
 */

const log = createLogger("dm-crypto");

/** Said to the person as it is, when a message cannot be sent the way it should. */
export class EncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EncryptionError";
  }
}

export interface Me {
  userId: string;
  /** Names the account on this device: `origin|user id`. Calls use the same. */
  account: string;
}

export const accountOf = (userId: string) => `${getStoredInstance()?.origin ?? "instance"}|${userId}`;

let lastAccount: string | undefined;

async function whoAmI(client: QueryClient): Promise<Me> {
  const profile = await client.ensureQueryData({ queryKey: userKeys.profile, queryFn: getMyProfile });
  const account = accountOf(profile.user_id);
  // What one account has opened is not for the next one.
  if (lastAccount !== undefined && lastAccount !== account) forgetOpened();
  lastAccount = account;
  return { userId: profile.user_id, account };
}

// ─── The two people's devices ────────────────────────────────

export interface ConversationDevices {
  conversationId: string;
  mine: DeviceKeys[];
  theirs: DeviceKeys[];
  /** Whether this device is one of `mine`. If it isn't, others don't encrypt for it and nothing new can be read here. */
  listed: boolean;
}

/** How the API addresses the other person of a conversation, as far as this app has come across it. */
const peers = new Map<string, string>();
export const rememberPeer = (conversationId: string, peer: string) => void peers.set(conversationId, peer);

export const peerOf = (conversationId: string): string | undefined => peers.get(conversationId);

const check = async (list: WireDevice[] | undefined) => (await Promise.all((list ?? []).map(checkDevice))).filter((d) => d !== null);

export async function loadDevices(client: QueryClient, peer: string): Promise<ConversationDevices> {
  const me = await whoAmI(client);
  const ask = () => authed.query<{ conversation_id: string; mine?: WireDevice[]; theirs?: WireDevice[] }>("GET", "/api/v1/dms/keys", { query: { peer } });
  const device = await loadDevice(me.account);
  const own = device.identity.keyId;
  const lists = (list: WireDevice[] | undefined) => list?.some((d) => d.key_id === own) === true;
  let answer = await ask();
  if (!lists(answer.mine)) {
    // Not registered yet, or removed since. Registering fails when the account has as many devices as it can have.
    await registerDevice(me.account, device).catch((error: unknown) => log.warn("couldn't register this device", error));
    answer = await ask();
  }
  const [mine, theirs] = await Promise.all([check(answer.mine), check(answer.theirs)]);
  if (theirs.length < (answer.theirs?.length ?? 0)) {
    log.warn("some of their devices have keys that do not check out");
    if (theirs.length === 0) throw new EncryptionError("Their devices' keys don't check out, so nothing can be encrypted for them.");
  }
  trust.note(me.account, answer.conversation_id, mine, theirs, own);
  return { conversationId: answer.conversation_id, mine, theirs, listed: lists(answer.mine) };
}

/** Adds this device to the account again after it was removed. */
export async function addAgain(client: QueryClient): Promise<void> {
  const { account } = await whoAmI(client);
  await registerDevice(account, await loadDevice(account), true);
  await client.invalidateQueries({ queryKey: ["dms", "devices"] });
}

/** How old the list of devices may be when a message is sent. */
const FRESH_MS = 20_000;

const devicesOf = (client: QueryClient, peer: string, staleTime = FRESH_MS) =>
  client.fetchQuery({ queryKey: dmKeys.devices(peer), queryFn: () => loadDevices(client, peer), staleTime, retry: false });

/** Whether the signed-in server carries encrypted messages at all. */
export async function serverEncrypts(client: QueryClient): Promise<boolean> {
  const info = await client.ensureQueryData({ queryKey: serverKeys.info, queryFn: getServerInfo });
  return info.encrypted_direct_messages === true;
}

const publicKeys = ({ identity, encryptionKey }: Device): DeviceKeys => ({ keyId: identity.keyId, publicKey: identity.publicKey, encryptionKey });

const registeredSlot = (account: string) => `pb_dm_device:${account}`;

/**
 * Tells the server about this device, so messages are encrypted for it too. Only once: if it isn't listed after that,
 * someone removed it, and it must not come back by itself. `again` is for when its owner says so.
 */
export async function registerDevice(account: string, device: Device, again = false): Promise<void> {
  const { keyId } = device.identity;
  if (!again && localStorage.getItem(registeredSlot(account)) === keyId) return;
  await authed.body("PUT", "/api/v1/identity-keys", {
    public_key: device.identity.publicKey,
    label: navigator.platform || "This device",
    encryption_key: device.encryptionKey,
    encryption_signature: device.encryptionSignature,
  });
  localStorage.setItem(registeredSlot(account), keyId);
}

// ─── Sending ─────────────────────────────────────────────────

export const STANDING_COPY: Record<Exclude<Standing, "on">, string> = {
  held: "A device was added since you compared safety numbers. Check it before you write.",
  never: "They can't read encrypted messages yet.",
  gone: "None of their devices can read encrypted messages right now.",
};

export type Seal = (body: Omit<MessageBody, "sentAt">) => Promise<SealedMessage>;

/**
 * Seals what you write to `peer`, or null when it goes out unencrypted: the server is too old for it, or they have
 * never had an app that can read it and you chose to write anyway. Throws when it must not go out at all.
 */
export async function sealerFor(client: QueryClient, peer: string): Promise<Seal | null> {
  const me = await whoAmI(client);
  if (!(await serverEncrypts(client))) {
    const id = [...peers].find(([, p]) => p === peer)?.[0];
    // A server that could carry them yesterday and says it can't today is not taken at its word.
    if (id && Object.keys(trust.conversation(me.account, id).devices).length > 0) throw new EncryptionError("Your server has stopped carrying encrypted messages, so this wasn't sent.");
    return null;
  }
  const { conversationId, mine, theirs } = await devicesOf(client, peer);
  const known = trust.conversation(me.account, conversationId);
  const state = standing(
    known,
    mine.map((d) => d.keyId),
    theirs.map((d) => d.keyId),
  );
  if (state === "never" && known.plain) return null;
  if (state !== "on") throw new EncryptionError(STANDING_COPY[state]);

  const device = await loadDevice(me.account);
  const own = publicKeys(device);
  const recipients = [own, ...mine.filter((d) => d.keyId !== own.keyId), ...theirs.filter((d) => d.keyId !== own.keyId)];
  return async (body) => {
    const full = { ...body, sentAt: new Date().toISOString() };
    const sealed = await sealMessage(full, conversationId, device, recipients);
    // It comes back from the server sealed; this way it need not be opened again.
    remember(sealed, me.userId, full);
    return sealed;
  };
}

// ─── Reading ─────────────────────────────────────────────────

/** The server has taken a message sealed here, and given it this id. */
export function sentAs(messageId: string, sealed: SealedMessage): void {
  const sent = opened.get(sealed.signature);
  if (sent) inItsPlace(messageId, sealed.conversation, sent.authorId, sent.body.id);
}

/** What was opened while the app runs, by signature. */
const opened = new Map<string, { authorId: string; body: MessageBody }>();
const KEPT = 3_000;

function remember(sealed: SealedMessage, authorId: string, body: MessageBody): void {
  opened.set(sealed.signature, { authorId, body });
  if (opened.size > KEPT) opened.delete(opened.keys().next().value!);
}

/** Which message each body was found in: one that shows up in a second place was put there by a server. */
const places = new Map<string, string>();

function inItsPlace(messageId: string, conversationId: string, authorId: string, bodyId: string): boolean {
  const name = `${conversationId}|${authorId}|${bodyId}`;
  const [place, body] = [places.get(name), places.get(messageId)];
  if ((place !== undefined && place !== messageId) || (body !== undefined && body !== name)) return false;
  places.set(name, messageId);
  places.set(messageId, name);
  return true;
}

/** The id its sender gave a message that was opened here. An edit keeps it. */
export const bodyIdOf = (messageId: string): string | undefined => places.get(messageId)?.split("|").pop();

interface Origin {
  messageId: string;
  conversationId: string;
  authorId: string;
}

type Opened = { encryption: Encryption; body?: MessageBody };

const UNVERIFIED: Opened = { encryption: { state: "unverified" } };

/** Without waiting, for one this app has opened before. */
function known(sealed: SealedMessage, { messageId, conversationId, authorId }: Origin): Opened | null {
  const found = opened.get(sealed.signature);
  if (!found) return null;
  if (found.authorId !== authorId || sealed.conversation !== conversationId || !inItsPlace(messageId, conversationId, authorId, found.body.id)) return UNVERIFIED;
  return { encryption: { state: "open" }, body: found.body };
}

async function open(client: QueryClient, sealed: SealedMessage, origin: Origin): Promise<Opened> {
  const before = known(sealed, origin);
  // A signature is only as good as what it was checked against, so the whole is checked again unless it is the same.
  if (before) return before;
  const { conversationId, authorId } = origin;
  if (sealed.conversation !== conversationId) return UNVERIFIED;
  const me = await whoAmI(client);
  const device = await loadDevice(me.account);
  if (!Object.hasOwn(sealed.keys, device.identity.keyId)) return { encryption: { state: "unreadable" } };

  // Yours must be signed by a device of yours, theirs by one of theirs.
  const signer = () => {
    if (authorId === me.userId) return sealed.from === device.identity.keyId ? device.identity : trust.me(me.account).devices[sealed.from];
    return trust.conversation(me.account, conversationId).devices[sealed.from];
  };
  let from = signer();
  if (!from) {
    const peer = peers.get(conversationId);
    try {
      if (peer) await devicesOf(client, peer, 1_000);
    } catch (error) {
      log.debug("couldn't ask for the devices of a message's author", error);
      return { encryption: { state: "waiting", sealed } };
    }
    from = signer();
    if (!from && !peer) return { encryption: { state: "waiting", sealed } };
  }
  if (!from || !(await isSignedBy(sealed, from.publicKey))) return UNVERIFIED;
  const body = await openMessage(sealed, device);
  if (!body) return { encryption: { state: "unreadable" } };
  if (!inItsPlace(origin.messageId, conversationId, authorId, body.id)) return UNVERIFIED;
  remember(sealed, authorId, body);
  return { encryption: { state: "open" }, body };
}

/** The attachments as the message describes them. The server only knows where each file is. */
export function describeAttachments(attachments: Attachment[], files: SealedFile[]): Attachment[] {
  return attachments.flatMap((a) => {
    if (a.type !== "encrypted" && !a.sealed) return [a]; // a sticker
    const file = files.find((f) => f.ref === (a.sealed?.ref ?? a.filename));
    if (!file) return [];
    return [{ url: a.url, filename: file.name, type: file.type, size: file.size, sealed: file, ...(file.description ? { description: file.description } : {}) }];
  });
}

const REPLY_LENGTH = 200;

const withBody = (message: Message, { encryption, body }: Opened): Message =>
  body ? { ...message, encryption, text: body.text, attachments: describeAttachments(message.attachments, body.files) } : { ...message, encryption, text: "" };

const replyWithBody = (reply: ReplyPreview, { encryption, body }: Opened): ReplyPreview => ({
  ...reply,
  encryption,
  text: body?.text.slice(0, REPLY_LENGTH) ?? "",
});

const isLocked = (e: Encryption | undefined) => e?.state === "sealed" || e?.state === "waiting";
export const isSealed = (message: Message): boolean => isLocked(message.encryption) || isLocked(message.replyTo?.encryption);

const originOf = (m: Message): Origin => ({ messageId: m.id, conversationId: m.channelId, authorId: m.authorId });
const replyOrigin = (m: Message, r: ReplyPreview): Origin => ({ messageId: r.id, conversationId: m.channelId, authorId: r.authorId });

/** The message with whatever of it was opened before, at once. */
export function openKnown(message: Message): Message {
  let next = message;
  const { encryption, replyTo } = message;
  if (encryption && "sealed" in encryption) {
    const found = known(encryption.sealed, originOf(message));
    if (found) next = withBody(next, found);
  }
  if (replyTo?.encryption && "sealed" in replyTo.encryption) {
    const found = known(replyTo.encryption.sealed, replyOrigin(message, replyTo));
    if (found) next = { ...next, replyTo: replyWithBody(replyTo, found) };
  }
  return next;
}

async function openOne(client: QueryClient, message: Message): Promise<Message> {
  let next = message;
  const { encryption, replyTo } = message;
  if (encryption && "sealed" in encryption) next = withBody(next, await open(client, encryption.sealed, originOf(message)));
  if (replyTo?.encryption && "sealed" in replyTo.encryption) {
    next = { ...next, replyTo: replyWithBody(replyTo, await open(client, replyTo.encryption.sealed, replyOrigin(message, replyTo))) };
  }
  return next;
}

/** The same messages, with the sealed ones opened as far as this device can. */
export function openMessages(client: QueryClient, messages: Message[]): Promise<Message[]> {
  return Promise.all(
    messages.map(async (message) => {
      if (!isSealed(message)) return message;
      try {
        return await openOne(client, message);
      } catch (error) {
        log.warn("couldn't open a message", error);
        return message;
      }
    }),
  );
}

/** Between tests, and when another account is signed in. */
export function forgetOpened(): void {
  opened.clear();
  places.clear();
  peers.clear();
}
