import { describe, expect, it } from "vitest";
import { memoryKeyStore } from "../../calls/crypto/identity";
import { checkDevice, loadDevice, type Device, type DeviceKeys, type WireDevice } from "./device";
import { asSealed, isSignedBy, openMessage, sealMessage, type MessageBody } from "./envelope";
import { openFile, sealFile } from "./files";
import { conversationNumber, standing, trust } from "./trust";

const device = () => loadDevice("me", memoryKeyStore());
const wire = (d: Device): WireDevice => ({ key_id: d.identity.keyId, public_key: d.identity.publicKey, encryption_key: d.encryptionKey, encryption_signature: d.encryptionSignature });
const keysOf = async (d: Device) => (await checkDevice(wire(d)))!;
const body: MessageBody = { id: "b1", sentAt: "2027-01-02T10:00:00.000Z", text: "meet at the reef", files: [{ ref: "r1", name: "map.png", type: "image/png", size: 3, key: "k" }] };

describe("a device's keys", () => {
  it("are believed when they belong together", async () => {
    const ada = await device();
    expect(await keysOf(ada)).toMatchObject({ keyId: ada.identity.keyId, encryptionKey: ada.encryptionKey });
  });

  it("are refused when a server swaps one of them", async () => {
    const [ada, eve] = [await device(), await device()];
    expect(await checkDevice({ ...wire(ada), encryption_key: eve.encryptionKey })).toBeNull();
    expect(await checkDevice({ ...wire(ada), encryption_key: eve.encryptionKey, encryption_signature: eve.encryptionSignature })).toBeNull();
    expect(await checkDevice({ ...wire(eve), key_id: ada.identity.keyId })).toBeNull();
    expect(await checkDevice({})).toBeNull();
  });
});

describe("a sealed message", () => {
  it("opens on every device it is for, and on no other", async () => {
    const [ada, adaToo, ben, eve] = await Promise.all([device(), device(), device(), device()]);
    const sealed = await sealMessage(body, "dm-1", ada, await Promise.all([ada, adaToo, ben].map(keysOf)));
    for (const d of [ada, adaToo, ben]) expect(await openMessage(sealed, d)).toEqual(body);
    expect(await openMessage(sealed, eve)).toBeNull();
    expect(JSON.stringify(sealed)).not.toMatch(/reef|map\.png/);
    expect(asSealed(JSON.parse(JSON.stringify(sealed)))).toEqual(sealed);
  });

  it("is signed as a whole by its sender", async () => {
    const [ada, ben] = [await device(), await device()];
    const sealed = await sealMessage(body, "dm-1", ada, [await keysOf(ben)]);
    expect(await isSignedBy(sealed, ada.identity.publicKey)).toBe(true);
    expect(await isSignedBy(sealed, ben.identity.publicKey)).toBe(false);
    for (const change of [{ conversation: "dm-2" }, { body: `${sealed.body}AA` }, { keys: { ...sealed.keys, ["0".repeat(32)]: "AA" } }, { iv: "AAAAAAAAAAAAAAAA" }]) {
      expect(await isSignedBy({ ...sealed, ...change }, ada.identity.publicKey)).toBe(false);
    }
  });

  it("says little about its length", async () => {
    const ada = await device();
    const to: DeviceKeys[] = [await keysOf(ada)];
    const sizes = await Promise.all(["hi", "a somewhat longer answer"].map(async (text) => (await sealMessage({ ...body, text }, "dm-1", ada, to)).body.length));
    expect(sizes[0]).toBe(sizes[1]);
  });

  it("takes nothing for granted in what someone else's app wrote", async () => {
    const ada = await device();
    const odd = { ...body, text: 5, files: [{ ref: "r", key: "k", name: "x".repeat(999), type: "TEXT/HTML", size: -1, preview: "https://tracker.example/x.png" }, "junk"] } as unknown as MessageBody;
    const opened = await openMessage(await sealMessage(odd, "dm-1", ada, [await keysOf(ada)]), ada);
    expect(opened!.text).toBe("");
    expect(opened!.files).toEqual([{ ref: "r", key: "k", name: "x".repeat(255), type: "text/html", size: 0 }]);
  });
});

describe("a sealed file", () => {
  const MB = 1024 * 1024;
  const digest = async (b: Blob) => new Uint8Array(await crypto.subtle.digest("SHA-256", await b.arrayBuffer())).join();

  it("comes back as it was, in any size", async () => {
    for (const size of [0, 5, MB, MB + 1]) {
      const file = new Blob([new Uint8Array(size).fill(7)]);
      const { sealed, key } = await sealFile(file);
      const opened = await openFile(sealed, key, "image/png");
      expect(opened.type).toBe("image/png");
      expect(opened.size).toBe(size);
      expect(await digest(opened)).toBe(await digest(file));
    }
  });

  it("does not open when something is cut off, moved or changed", async () => {
    const { sealed, key } = await sealFile(new Blob([new Uint8Array(2 * MB).fill(7)]));
    const piece = MB + 16;
    await expect(openFile(sealed.slice(0, piece), key, "")).rejects.toThrow();
    await expect(openFile(new Blob([sealed.slice(piece), sealed.slice(0, piece)]), key, "")).rejects.toThrow();
    await expect(openFile(sealed, (await sealFile(new Blob(["x"]))).key, "")).rejects.toThrow();
  });
});

describe("trust", () => {
  const key = (keyId: string) => ({ keyId, publicKey: {}, encryptionKey: {} }) as unknown as DeviceKeys;
  const note = (account: string, mine: string[], theirs: string[]) => trust.note(account, "c", mine.map(key), theirs.map(key), "a1");

  it("points out devices that turn up later, but not the first ones nor this one", () => {
    note("t1", [], ["b1"]);
    note("t1", ["a1"], ["b1"]);
    expect([trust.me("t1").news, trust.conversation("t1", "c").news]).toEqual([[], []]);
    note("t1", ["a1", "a2"], ["b1", "b2"]);
    expect([trust.me("t1").news, trust.conversation("t1", "c").news]).toEqual([["a2"], ["b2"]]);
  });

  it("holds messages back when a device was added since the numbers were compared, not when one was removed", () => {
    note("t2", ["a1"], ["b1", "b2"]);
    trust.change("t2", "c", { verified: ["a1", "b1", "b2"] });
    const state = (mine: string[], theirs: string[]) => standing(trust.conversation("t2", "c"), mine, theirs);
    expect(state(["a1"], ["b1"])).toBe("on");
    expect(state(["a1"], ["b1", "b3"])).toBe("held");
    expect(state(["a1", "a3"], ["b1"])).toBe("held");
  });

  it("never takes someone who had keys for someone without", () => {
    expect(standing(trust.conversation("t3", "c"), ["a1"], [])).toBe("never");
    note("t3", ["a1"], ["b1"]);
    expect(standing(trust.conversation("t3", "c"), ["a1"], [])).toBe("gone");
  });

  it("gives both people the same number, and another once a device is added", async () => {
    const number = await conversationNumber("c", ["a1", "a2"], ["b1"]);
    expect(number).toMatch(/^(\d{5} ){11}\d{5}$/);
    expect(await conversationNumber("c", ["b1"], ["a2", "a1"])).toBe(number);
    expect(await conversationNumber("c", ["a1", "a2"], ["b1", "e1"])).not.toBe(number);
  });
});
