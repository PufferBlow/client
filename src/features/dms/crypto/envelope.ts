import { fromBase64Url, toBase64Url, verifySignature, type PublicJwk } from "../../calls/crypto/identity";
import { newKeyPair, pointOf, sharedSecret, type Device, type DeviceKeys, type Point } from "./device";

/**
 * A direct message as the servers see it. The text and what is known about its files are encrypted with a key made for
 * this one message, and that key is encrypted once for each device of the two people. The sender's identity key signs
 * the whole. The server repo's `docs/developer/encrypted-messages.md` describes the format; change both together.
 */
export interface SealedMessage {
  v: 1;
  /** The conversation it was written in. It opens in no other. */
  conversation: string;
  /** The id of the identity key that signed it. */
  from: string;
  ephemeral: Point;
  /** The message's key, encrypted for each device, by the id of its identity key. */
  keys: Record<string, string>;
  iv: string;
  body: string;
  signature: string;
}

/** What a message says about one of its files. The file itself is stored apart, encrypted with `key`. */
export interface SealedFile {
  /** The name the encrypted file goes by, which finds it among the message's attachments. */
  ref: string;
  name: string;
  type: string;
  size: number;
  key: string;
  /** A tiny copy of a picture, as a `data:` address. */
  preview?: string;
  description?: string;
}

export interface MessageBody {
  /** Made by the sender: the same message delivered twice, or in another's place, can be told by it. */
  id: string;
  sentAt: string;
  text: string;
  files: SealedFile[];
}

const AES = "AES-GCM";
/** Messages are filled up to a multiple of this, so their size says little about them. */
const PADDING = 256;
/** The key it goes with is used once, so the nonce need not differ. */
const ZERO_IV = new Uint8Array(12);

const encode = (value: string) => new TextEncoder().encode(value);

const signedText = (m: Omit<SealedMessage, "signature">) =>
  encode(
    [
      "pufferblow-dm-v1",
      m.conversation,
      m.from,
      m.ephemeral.x,
      m.ephemeral.y,
      ...Object.keys(m.keys)
        .sort()
        .map((id) => `${id}:${m.keys[id]}`),
      m.iv,
      m.body,
    ].join("\n"),
  );

const bodyContext = (conversation: string, from: string) => encode(`pufferblow-dm-body-v1\n${conversation}\n${from}`);

/** The key that the message's key is encrypted with for one device. */
const wrappingKey = (secret: CryptoKey, conversation: string, keyId: string, use: "encrypt" | "decrypt") =>
  crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: encode(`pufferblow-dm-key-v1\n${conversation}\n${keyId}`) },
    secret,
    { name: AES, length: 256 },
    false,
    [use],
  );

export async function sealMessage(body: MessageBody, conversation: string, device: Pick<Device, "identity">, recipients: DeviceKeys[]): Promise<SealedMessage> {
  const from = device.identity.keyId;
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey("raw", raw, AES, false, ["encrypt"]);
  // JSON may end in spaces, so that is what it is filled up with.
  const written = encode(JSON.stringify({ v: 1, id: body.id, sent_at: body.sentAt, text: body.text, files: body.files }));
  const padded = new Uint8Array(Math.ceil((written.length + 1) / PADDING) * PADDING).fill(0x20);
  padded.set(written);
  const sealed = await crypto.subtle.encrypt({ name: AES, iv, additionalData: bodyContext(conversation, from) }, key, padded);

  const once = await newKeyPair();
  const keys = Object.fromEntries(
    await Promise.all(
      recipients.map(async (to) => {
        const wrap = await wrappingKey(await sharedSecret(once.privateKey, to.encryptionKey), conversation, to.keyId, "encrypt");
        return [to.keyId, toBase64Url(new Uint8Array(await crypto.subtle.encrypt({ name: AES, iv: ZERO_IV }, wrap, raw)))] as const;
      }),
    ),
  );
  const message = { v: 1 as const, conversation, from, ephemeral: await pointOf(once.publicKey), keys, iv: toBase64Url(iv), body: toBase64Url(new Uint8Array(sealed)) };
  return { ...message, signature: await device.identity.sign(signedText(message)) };
}

const record = (value: unknown): Record<string, unknown> | null => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

/** The sealed message in what a server sent, if it has the shape of one. */
export function asSealed(value: unknown): SealedMessage | null {
  const m = record(value);
  const ephemeral = record(m?.ephemeral);
  const keys = record(m?.keys);
  if (!m || m.v !== 1 || !ephemeral || !keys) return null;
  const texts = [m.conversation, m.from, m.iv, m.body, m.signature, ephemeral.x, ephemeral.y, ...Object.values(keys)];
  return texts.every((t) => typeof t === "string") ? (value as SealedMessage) : null;
}

export const isSignedBy = (sealed: SealedMessage, publicKey: PublicJwk) => verifySignature(publicKey, signedText(sealed), sealed.signature);

const MAX_FILES = 100;
const MAX_PREVIEW = 16 * 1024;

/** Written by someone else's app, so nothing in it is taken for granted. */
function asFile(value: unknown): SealedFile[] {
  const f = record(value);
  if (!f || typeof f.ref !== "string" || typeof f.key !== "string" || typeof f.name !== "string" || typeof f.type !== "string") return [];
  const preview = typeof f.preview === "string" && f.preview.length <= MAX_PREVIEW && /^data:image\/(webp|png|jpeg|avif);base64,/.test(f.preview) ? f.preview : undefined;
  return [
    {
      ref: f.ref,
      key: f.key,
      name: f.name.slice(0, 255) || "file",
      type: f.type.slice(0, 100).toLowerCase(),
      size: typeof f.size === "number" && Number.isSafeInteger(f.size) && f.size >= 0 ? f.size : 0,
      ...(preview ? { preview } : {}),
      ...(typeof f.description === "string" && f.description ? { description: f.description.slice(0, 1000) } : {}),
    },
  ];
}

/** What it says, or null when it was not encrypted for this device (or is damaged). Check the signature first. */
export async function openMessage(sealed: SealedMessage, device: Device): Promise<MessageBody | null> {
  const mine = device.identity.keyId;
  const wrapped = Object.hasOwn(sealed.keys, mine) ? sealed.keys[mine] : undefined;
  if (!wrapped) return null;
  try {
    const unwrap = await wrappingKey(await device.agree(sealed.ephemeral), sealed.conversation, mine, "decrypt");
    const raw = await crypto.subtle.decrypt({ name: AES, iv: ZERO_IV }, unwrap, fromBase64Url(wrapped));
    const key = await crypto.subtle.importKey("raw", raw, AES, false, ["decrypt"]);
    const opened = await crypto.subtle.decrypt({ name: AES, iv: fromBase64Url(sealed.iv), additionalData: bodyContext(sealed.conversation, sealed.from) }, key, fromBase64Url(sealed.body));
    const body = record(JSON.parse(new TextDecoder().decode(opened)));
    if (!body || body.v !== 1 || typeof body.id !== "string") return null;
    return {
      id: body.id,
      sentAt: typeof body.sent_at === "string" ? body.sent_at : "",
      text: typeof body.text === "string" ? body.text : "",
      files: Array.isArray(body.files) ? body.files.slice(0, MAX_FILES).flatMap(asFile) : [],
    };
  } catch {
    return null;
  }
}
