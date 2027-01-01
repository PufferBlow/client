import { descriptionOf, formatBytes, withDescription } from "../../lib/files";
import { createLogger } from "../../lib/logger";
import type { ServerInfo } from "../server/types";

/**
 * Pictures in messages are converted to AVIF here, before they go up. The server would do it otherwise, which is
 * most of what an upload costs it, and the converted file is a fraction of the size to send.
 *
 * It is only ever a saving: whatever cannot be converted goes up as it is, and the server handles it.
 */

const log = createLogger("pictures");

const CONVERTIBLE = ["image/jpeg", "image/png", "image/webp"];
/** Smaller than this, there is nothing to gain. */
const MIN_BYTES = 16 * 1024;
/** A picture that takes longer than this goes up as it is. */
const TIMEOUT_MS = 20_000;
/** The encoder holds a lot of memory, so it is let go of when no picture has come for a while. */
const IDLE_MS = 30_000;

let worker: Worker | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<unknown> = Promise.resolve();

function stopWorker(): void {
  worker?.terminate();
  worker = null;
}

function encode(file: File): Promise<ArrayBuffer | null> {
  clearTimeout(idle);
  worker ??= new Worker(new URL("./avifWorker.ts", import.meta.url), { type: "module" });
  const current = worker;
  return new Promise<ArrayBuffer | null>((resolve, reject) => {
    const giveUp = (reason: string) => {
      stopWorker();
      reject(new Error(reason));
    };
    const timer = setTimeout(() => giveUp("took too long"), TIMEOUT_MS);
    current.onerror = (event) => {
      clearTimeout(timer);
      giveUp(event.message || "the converter could not start");
    };
    current.onmessage = ({ data }: MessageEvent<{ avif: ArrayBuffer | null; problem?: string }>) => {
      clearTimeout(timer);
      if (data.problem) reject(new Error(data.problem));
      else resolve(data.avif);
    };
    current.postMessage(file);
  }).finally(() => {
    idle = setTimeout(stopWorker, IDLE_MS);
  });
}

async function convert(file: File): Promise<File> {
  const startedAt = performance.now();
  try {
    const avif = await encode(file);
    if (!avif || avif.byteLength >= file.size) return file;
    log.debug(`converted a picture from ${formatBytes(file.size)} to ${formatBytes(avif.byteLength)} in ${Math.round(performance.now() - startedAt)}ms`);
    // It keeps its name: the server checks that against the types it allows, and renames the file itself.
    return withDescription(new File([avif], file.name, { type: "image/avif", lastModified: file.lastModified }), descriptionOf(file));
  } catch (error) {
    log.warn("couldn't convert a picture, sending it as it is", error);
    return file;
  }
}

/** What each file became, so that sending a message again does not convert its pictures again. */
const converted = new WeakMap<File, Promise<File>>();

function finished(file: File): Promise<File> {
  if (!CONVERTIBLE.includes(file.type) || file.size < MIN_BYTES) return Promise.resolve(file);
  let result = converted.get(file);
  if (!result) {
    // One at a time: each takes a whole processor core and a lot of memory.
    result = queue.then(() => convert(file));
    queue = result;
    converted.set(file, result);
  }
  return result;
}

/** The files as they should go up to this server, in the same order. Never fails. */
export function finishPictures(files: File[], server: Pick<ServerInfo, "takes_finished_avif"> | undefined): Promise<File[]> {
  // An older server would convert them a second time, at a loss.
  if (!server?.takes_finished_avif) return Promise.resolve(files);
  return Promise.all(files.map(finished));
}
