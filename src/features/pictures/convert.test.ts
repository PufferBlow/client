import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as convert from "./convert";

type Answer = { avif: ArrayBuffer | null; problem?: string } | "crash" | "silence";

let answers: Answer[];
let asked: File[];
let workers: number;

class FakeWorker {
  onmessage?: (event: { data: unknown }) => void;
  onerror?: (event: { message: string }) => void;
  terminate = vi.fn();
  constructor() {
    workers += 1;
  }
  postMessage(file: File) {
    asked.push(file);
    const answer = answers.shift() ?? { avif: new ArrayBuffer(100) };
    if (answer === "silence") return;
    queueMicrotask(() => (answer === "crash" ? this.onerror?.({ message: "no wasm" }) : this.onmessage?.({ data: answer })));
  }
}

const server = { takes_finished_avif: true };
const file = (name = "photo.jpg", type = "image/jpeg", size = 20_000) => new File([new Uint8Array(size)], name, { type });

describe("finishPictures", () => {
  let finishPictures: typeof convert.finishPictures;

  beforeEach(async () => {
    answers = [];
    asked = [];
    workers = 0;
    vi.stubGlobal("Worker", FakeWorker);
    vi.resetModules();
    ({ finishPictures } = await import("./convert"));
  });

  it("converts a picture, which keeps its name and description", async () => {
    // The module was loaded afresh, and descriptions live in the copy of `files` it uses.
    const files = await import("../../lib/files");
    const [sent] = await finishPictures([files.withDescription(file("SPOILER_photo.jpg"), "A harbour")], server);
    expect(sent).toMatchObject({ name: "SPOILER_photo.jpg", type: "image/avif", size: 100 });
    expect(files.descriptionOf(sent!)).toBe("A harbour");
  });

  it("leaves everything alone for a server that would convert it again", async () => {
    const files = [file()];
    expect(await finishPictures(files, {})).toEqual(files);
    expect(await finishPictures(files, undefined)).toEqual(files);
    expect(asked).toHaveLength(0);
  });

  it("only asks about still pictures worth converting, and keeps the order", async () => {
    const files = [file("a.gif", "image/gif"), file("b.png", "image/png"), file("c.mp4", "video/mp4"), file("d.jpg", "image/jpeg", 500)];
    const sent = await finishPictures(files, server);
    expect(asked).toEqual([files[1]]);
    expect(sent.map((f) => f.type)).toEqual(["image/gif", "image/avif", "video/mp4", "image/jpeg"]);
  });

  it.each<[string, Answer]>([
    ["should go up as it is", { avif: null }],
    ["got larger", { avif: new ArrayBuffer(20_000) }],
    ["cannot be read", { avif: null, problem: "The source image could not be decoded" }],
    ["crashed the converter", "crash"],
  ])("sends the original of a picture that %s, and goes on with the next", async (_, answer) => {
    answers = [answer];
    const files = [file("a.jpg"), file("b.jpg")];
    const sent = await finishPictures(files, server);
    expect(sent[0]).toBe(files[0]);
    expect(sent[1]!.type).toBe("image/avif");
  });

  it("does not wait for ever", async () => {
    vi.useFakeTimers();
    try {
      answers = ["silence"];
      const original = file();
      const sending = finishPictures([original], server);
      await vi.advanceTimersByTimeAsync(20_000);
      expect((await sending)[0]).toBe(original);
    } finally {
      vi.useRealTimers();
    }
  });

  it("converts a picture once, however often the message is sent", async () => {
    const original = file();
    const [first] = await finishPictures([original], server);
    const [again] = await finishPictures([original], server);
    expect(again).toBe(first);
    expect(asked).toHaveLength(1);
    expect(workers).toBe(1);
  });
});
