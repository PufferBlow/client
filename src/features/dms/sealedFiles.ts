import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { descriptionOf, fileKind, formatBytes, withDescription } from "../../lib/files";
import { createLogger } from "../../lib/logger";
import { resolveAssetUrl } from "../../services/authed";
import type { Attachment } from "../messages/types";
import { finishPictures } from "../pictures/convert";
import type { ServerInfo } from "../server/types";
import { combinedProgress, type Progress } from "../transfers/store";
import { uploadAttachment } from "./api";
import { EncryptionError } from "./crypto/session";
import type { SealedFile } from "./crypto/envelope";
import { openFile, sealFile } from "./crypto/files";
import { withoutMetadata } from "./crypto/metadata";

/**
 * Files of end-to-end encrypted messages. What the server does for a file it can read happens here instead: it is
 * checked against the server's limits, its metadata is taken out, and pictures and videos get their tiny preview.
 */

const log = createLogger("dm-files");

// ─── Sending ─────────────────────────────────────────────────

const MB = 1024 * 1024;

/** Throws what the server would have said about a file it could look into. */
export function checkAllowed(file: File, server: ServerInfo | undefined): void {
  const kind = file.type === "image/gif" ? "gif" : fileKind(file.type);
  const limits: Record<typeof kind, [limit: number | null | undefined, types: string[] | null | undefined]> = {
    gif: [server?.max_gif_size, server?.allowed_gif_types],
    image: [server?.max_image_size, server?.allowed_image_types],
    video: [server?.max_video_size, server?.allowed_video_types],
    audio: [server?.max_audio_size, null],
    file: [server?.max_file_size, server?.allowed_file_types],
  };
  const [limit, types] = limits[kind];
  if (limit && file.size > limit * MB) throw new EncryptionError(`${file.name} is ${formatBytes(file.size)}. This server allows ${limit} MB for a file of its kind.`);
  const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase() ?? "";
  if (types?.length && !types.includes("*") && !types.includes(extension)) throw new EncryptionError(`This server doesn't take ${extension ? `.${extension} files` : "files like that one"}.`);
}

const PREVIEW_SIDE = 32;
const PREVIEW_WAIT_MS = 4_000;

function drawSmall(source: CanvasImageSource, width: number, height: number): string | undefined {
  const scale = Math.min(1, PREVIEW_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp", 0.7);
}

function firstFrame(file: Blob): Promise<string | undefined> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  return new Promise<string | undefined>((resolve) => {
    setTimeout(() => resolve(undefined), PREVIEW_WAIT_MS);
    video.onerror = () => resolve(undefined);
    video.onloadeddata = () => resolve(drawSmall(video, video.videoWidth, video.videoHeight));
    video.muted = true;
    video.preload = "auto";
    video.src = url;
  }).finally(() => {
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
  });
}

/** A tiny copy to show blurred until the file itself is here. Going without is fine. */
async function previewOf(file: Blob): Promise<string | undefined> {
  const kind = fileKind(file.type);
  try {
    if (kind === "video") return await firstFrame(file);
    if (kind !== "image" || typeof createImageBitmap !== "function") return undefined;
    const picture = await createImageBitmap(file);
    const small = drawSmall(picture, picture.width, picture.height);
    picture.close();
    return small;
  } catch (error) {
    log.debug("no preview for a file", error);
    return undefined;
  }
}

interface ReadyFile {
  sealed: Blob;
  entry: SealedFile;
  /** What the other person will see, to show here without fetching it again. */
  clean: Blob;
}

async function prepare(file: File, finished: File): Promise<ReadyFile> {
  // A converted picture was made from its pixels alone.
  const clean = finished === file ? await withoutMetadata(file) : finished;
  const [{ sealed, key }, preview] = await Promise.all([sealFile(clean), previewOf(clean)]);
  const description = descriptionOf(file);
  return {
    sealed,
    clean,
    entry: {
      ref: crypto.randomUUID(),
      name: file.name,
      type: clean.type || "application/octet-stream",
      size: clean.size,
      key,
      ...(preview && preview !== "data:," ? { preview } : {}),
      ...(description ? { description } : {}),
    },
  };
}

/** Encrypts and uploads the files of a message. `attachments` is what the server is told: where each is, and no more. */
export async function sendSealedFiles(
  files: File[],
  server: ServerInfo | undefined,
  onProgress?: (progress: Progress) => void,
): Promise<{ entries: SealedFile[]; attachments: Attachment[] }> {
  for (const file of files) checkAllowed(file, server);
  const finished = await finishPictures(files, server);
  const ready: ReadyFile[] = [];
  for (const [i, file] of files.entries()) ready.push(await prepare(file, finished[i]!)); // one at a time, as each is held in memory
  const forFile = onProgress && combinedProgress(ready.map((r) => r.sealed.size), onProgress);
  const attachments = await Promise.all(
    ready.map(async ({ sealed, entry, clean }, i) => {
      const { url } = await uploadAttachment(new File([sealed], "encrypted", { type: "application/octet-stream" }), forFile?.(i), true);
      keep(url, clean, entry.type);
      return { url, filename: entry.ref, type: "encrypted" };
    }),
  );
  return { entries: ready.map((r) => r.entry), attachments };
}

// ─── Showing ─────────────────────────────────────────────────

/**
 * Kinds the app shows itself. Anything else is given no type: an address made of it must never open as a page of
 * the app, with the app's rights.
 */
const SHOWN = /^(image\/(avif|webp|png|jpeg|gif|bmp)|video\/[\w.+-]+|audio\/[\w.+-]+)$/;
const safeType = (type: string) => (SHOWN.test(type) ? type : "application/octet-stream");

interface OpenedFile {
  url: string;
  size: number;
  /** How many places show it now. */
  used: number;
}

/** Opened files by where they came from, least recently used first. */
const openedFiles = new Map<string, OpenedFile>();
const opening = new Map<string, Promise<OpenedFile>>();
/** What is kept in memory of files that are no longer on screen. */
const KEEP_BYTES = 150 * MB;

function keep(url: string, file: Blob, type: string): OpenedFile {
  const before = openedFiles.get(url);
  if (before) return before;
  const opened = { url: URL.createObjectURL(new Blob([file], { type: safeType(type) })), size: file.size, used: 0 };
  openedFiles.set(url, opened);
  let held = [...openedFiles.values()].reduce((sum, f) => sum + f.size, 0);
  for (const [name, other] of openedFiles) {
    if (held <= KEEP_BYTES) break;
    if (other.used > 0 || other === opened) continue;
    URL.revokeObjectURL(other.url);
    openedFiles.delete(name);
    held -= other.size;
  }
  return opened;
}

async function download(url: string, file: SealedFile): Promise<Blob> {
  const response = await fetch(resolveAssetUrl(url) ?? url);
  if (!response.ok) throw new Error(`The file is not there (${response.status}).`);
  return openFile(await response.blob(), file.key, safeType(file.type));
}

function opened(url: string, file: SealedFile): Promise<OpenedFile> {
  const before = openedFiles.get(url);
  if (before) return Promise.resolve(before);
  let current = opening.get(url);
  if (!current) {
    current = download(url, file)
      .then((blob) => keep(url, blob, file.type))
      .finally(() => opening.delete(url));
    opening.set(url, current);
  }
  return current;
}

/** The file of an attachment, encrypted or not, to send it somewhere else. */
export async function fileOf(attachment: Attachment): Promise<File> {
  const { sealed } = attachment;
  let blob: Blob;
  if (sealed) blob = await download(attachment.url, sealed);
  else {
    const response = await fetch(resolveAssetUrl(attachment.url) ?? attachment.url);
    if (!response.ok) throw new Error(`The file is not there (${response.status}).`);
    blob = await response.blob();
  }
  return withDescription(new File([blob], attachment.filename, { type: sealed?.type ?? attachment.type }), attachment.description ?? "");
}

export type FileState = { status: "waiting" } | { status: "loading" } | { status: "ready"; url: string } | { status: "failed" };

const WAITING: FileState = { status: "waiting" };

/**
 * Where to show the files of encrypted messages from, in the order given, once they have been fetched and opened.
 * Only the `wanted` ones are fetched. A file that isn't encrypted is ready as it is.
 */
export function useSealedFiles(attachments: Attachment[], wanted: (attachment: Attachment) => boolean): FileState[] {
  const [states, setStates] = useState<Record<string, FileState>>({});
  const fetched = attachments.filter((a) => a.sealed && wanted(a));
  const latest = useRef(fetched);
  useLayoutEffect(() => {
    latest.current = fetched;
  });
  const names = fetched.map((a) => a.url).join(" ");

  useEffect(() => {
    let gone = false;
    const held: OpenedFile[] = [];
    const show = (url: string, state: FileState) => !gone && setStates((now) => ({ ...now, [url]: state }));
    for (const { url, sealed } of latest.current) {
      if (!openedFiles.has(url)) show(url, { status: "loading" });
      opened(url, sealed!)
        .then((file) => {
          if (gone) return;
          held.push(file);
          file.used += 1;
          show(url, { status: "ready", url: file.url });
        })
        .catch((error: unknown) => {
          log.warn("couldn't open an encrypted file", error);
          show(url, { status: "failed" });
        });
    }
    return () => {
      gone = true;
      for (const file of held) file.used -= 1;
    };
  }, [names]);

  return attachments.map((a) => {
    if (!a.sealed) return { status: "ready", url: resolveAssetUrl(a.url) ?? "" };
    const before = openedFiles.get(a.url);
    return states[a.url] ?? (before ? { status: "ready", url: before.url } : WAITING);
  });
}
