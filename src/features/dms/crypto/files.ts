import { fromBase64Url, toBase64Url } from "../../calls/crypto/identity";

/**
 * Files are encrypted in pieces with a key of their own, which travels inside the message. Each piece is numbered and
 * the last one is marked, so none can be left out, moved or cut off without it showing.
 */

const PIECE = 1024 * 1024;
const TAG = 16;
const AES = "AES-GCM";

const sealing = (index: number, last: boolean) => {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setUint32(8, index);
  return { name: AES, iv, additionalData: new TextEncoder().encode(last ? "last" : "more") };
};

export async function sealFile(file: Blob): Promise<{ sealed: Blob; key: string }> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey("raw", raw, AES, false, ["encrypt"]);
  const pieces: ArrayBuffer[] = [];
  const count = Math.max(1, Math.ceil(file.size / PIECE));
  for (let i = 0; i < count; i++) {
    const piece = await file.slice(i * PIECE, (i + 1) * PIECE).arrayBuffer();
    pieces.push(await crypto.subtle.encrypt(sealing(i, i === count - 1), key, piece));
  }
  return { sealed: new Blob(pieces), key: toBase64Url(raw) };
}

/** The file as it was. Throws when it is not whole, or not the one the key is for. */
export async function openFile(sealed: Blob, key: string, type: string): Promise<Blob> {
  const opening = await crypto.subtle.importKey("raw", fromBase64Url(key), AES, false, ["decrypt"]);
  const pieces: ArrayBuffer[] = [];
  const count = Math.max(1, Math.ceil(sealed.size / (PIECE + TAG)));
  for (let i = 0; i < count; i++) {
    const piece = await sealed.slice(i * (PIECE + TAG), (i + 1) * (PIECE + TAG)).arrayBuffer();
    pieces.push(await crypto.subtle.decrypt(sealing(i, i === count - 1), opening, piece));
  }
  return new Blob(pieces, { type });
}
