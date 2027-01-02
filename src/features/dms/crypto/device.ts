import { hasIndexedDb, indexedDbKeyStore, keyIdOf, loadIdentity, memoryKeyStore, verifySignature, type Identity, type KeyStore, type PublicJwk } from "../../calls/crypto/identity";

/**
 * This device's keys: the identity key it signs with (calls use it too), and the key that direct messages to it are
 * encrypted for. Both private halves stay in IndexedDB and cannot be read out, not even by this app. So a device
 * that has never been signed in on before cannot read what was sent earlier.
 */

const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;
const text = (value: string) => new TextEncoder().encode(value);

export interface Point {
  x: string;
  y: string;
}

export interface Device {
  identity: Identity;
  /** The public half of the key messages are encrypted for, and the identity key's word that it is this device's. */
  encryptionKey: PublicJwk;
  encryptionSignature: string;
  /** The secret shared with whoever holds the private half of `point`. */
  agree(point: Point): Promise<CryptoKey>;
}

/** One of someone's devices, as a server lists it. Nothing in it is believed before `checkDevice`. */
export interface WireDevice {
  key_id?: unknown;
  public_key?: unknown;
  encryption_key?: unknown;
  encryption_signature?: unknown;
  label?: unknown;
}

/** A device whose keys belong together. Whose device it is, only trust can say. */
export interface DeviceKeys {
  keyId: string;
  publicKey: PublicJwk;
  encryptionKey: PublicJwk;
  label?: string;
}

/** What an identity key signs about the encryption key of the same device. */
const statement = (keyId: string, key: Point) => text(`pufferblow-dm-device-v1\n${keyId}\n${key.x}\n${key.y}`);

/** What two keys have in common, ready to derive from. */
export async function sharedSecret(privateKey: CryptoKey, point: Point): Promise<CryptoKey> {
  const theirs = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: point.x, y: point.y }, ECDH, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: theirs }, privateKey, 256);
  return crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
}

export const newKeyPair = () => crypto.subtle.generateKey(ECDH, false, ["deriveBits"]);

export async function pointOf(publicKey: CryptoKey): Promise<Point> {
  const jwk = await crypto.subtle.exportKey("jwk", publicKey);
  return { x: String(jwk.x), y: String(jwk.y) };
}

async function load(store: KeyStore, name: string): Promise<Device> {
  const identity = await loadIdentity(store, name);
  const slot = `${name}:dm`;
  let pair = await store.get(slot);
  if (!pair) {
    const made = await newKeyPair();
    await store.put(slot, made);
    pair = (await store.get(slot)) ?? made;
  }
  const { privateKey, publicKey } = pair;
  const point = await pointOf(publicKey);
  return {
    identity,
    encryptionKey: { kty: "EC", crv: "P-256", ...point },
    encryptionSignature: await identity.sign(statement(identity.keyId, point)),
    agree: (other) => sharedSecret(privateKey, other),
  };
}

const pageStore = memoryKeyStore();
const loaded = new WeakMap<KeyStore, Map<string, Promise<Device>>>();

/** The keys of an account on this device (`origin|user id`), made on first use. Calls and messages share the one result. */
export function loadDevice(name: string, store: KeyStore = hasIndexedDb() ? indexedDbKeyStore : pageStore): Promise<Device> {
  let devices = loaded.get(store);
  if (!devices) loaded.set(store, (devices = new Map()));
  let device = devices.get(name);
  if (!device) {
    device = load(store, name);
    devices.set(name, device);
    device.catch(() => devices.delete(name));
  }
  return device;
}

function asPublicKey(value: unknown): PublicJwk | null {
  const { kty, crv, x, y } = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const coordinate = (c: unknown): c is string => typeof c === "string" && /^[\w-]{43}$/.test(c);
  return kty === "EC" && crv === "P-256" && coordinate(x) && coordinate(y) ? { kty, crv, x, y } : null;
}

/** The device, if its id is that of its identity key and its identity key signed its encryption key. */
export async function checkDevice(wire: WireDevice): Promise<DeviceKeys | null> {
  const publicKey = asPublicKey(wire.public_key);
  const encryptionKey = asPublicKey(wire.encryption_key);
  if (!publicKey || !encryptionKey || typeof wire.encryption_signature !== "string") return null;
  const keyId = await keyIdOf(publicKey);
  if (keyId !== wire.key_id) return null;
  if (!(await verifySignature(publicKey, statement(keyId, encryptionKey), wire.encryption_signature))) return null;
  return { keyId, publicKey, encryptionKey, ...(typeof wire.label === "string" && wire.label ? { label: wire.label } : {}) };
}
