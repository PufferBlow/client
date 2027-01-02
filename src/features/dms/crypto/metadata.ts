/**
 * Takes out of a picture or video what says where, when and with what it was made. The server does this for files it
 * can read; an encrypted one has to be clean before it leaves. The picture and sound themselves are not touched.
 *
 * Inside videos, what is removed is blanked in its place, so that nothing else moves.
 */

export class UncleanableFile extends Error {
  constructor() {
    super("That file can't be read, so details like its location can't be taken out of it.");
    this.name = "UncleanableFile";
  }
}

const latin = (bytes: Uint8Array) => String.fromCharCode(...bytes);
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** The file without its metadata, or the same file when it is of a kind that is stored as it comes. */
export async function withoutMetadata(file: File): Promise<Blob> {
  try {
    switch (file.type) {
      case "image/jpeg":
        return new Blob(cleanJpeg(await bytesOf(file)), { type: file.type });
      case "image/png":
        return new Blob(cleanPng(await bytesOf(file)), { type: file.type });
      case "image/webp":
        return new Blob(cleanWebp(await bytesOf(file)), { type: file.type });
      case "video/mp4":
      case "video/quicktime":
        return await cleanMp4(file);
      case "video/webm":
      case "video/x-matroska":
        return await cleanMatroska(file);
    }
  } catch {
    throw new UncleanableFile();
  }
  return file;
}

// ─── Pictures ────────────────────────────────────────────────

/** Which way up the picture is, from its Exif. */
function orientationOf(exif: Uint8Array): number {
  const view = viewOf(exif);
  const little = view.getUint16(6) === 0x4949;
  const start = 6 + view.getUint32(10, little);
  const count = view.getUint16(start, little);
  for (let i = 0; i < count; i++) {
    const at = start + 2 + i * 12;
    if (view.getUint16(at, little) === 0x0112) return view.getUint16(at + 8, little);
  }
  return 1;
}

/** An Exif that says only which way up the picture is. */
// prettier-ignore
const exifWith = (orientation: number) => Uint8Array.of(
  0xff, 0xe1, 0, 34, ...[..."Exif\0\0MM\0*"].map((c) => c.charCodeAt(0)), 0, 0, 0, 8,
  0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0,
);

function cleanJpeg(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>[] {
  const view = viewOf(bytes);
  if (view.getUint16(0) !== 0xffd8) throw new UncleanableFile();
  const kept = [bytes.subarray(0, 2)];
  for (let at = 2; ; ) {
    if (view.getUint8(at) !== 0xff) throw new UncleanableFile();
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xda) {
      // Some phones put a second picture, with its own Exif, after the first.
      const end = endOfPixels(bytes, at);
      return [...kept, bytes.subarray(at, end)];
    }
    const next = at + 2 + view.getUint16(at + 2);
    const part = bytes.subarray(at, next);
    const isExif = marker === 0xe1 && latin(part.subarray(4, 8)) === "Exif";
    // The colour profile (but not the index of further pictures that goes by the same number) and what decoders need.
    const wanted = marker < 0xe0 || marker === 0xe0 || marker === 0xee || (marker === 0xe2 && latin(part.subarray(4, 15)) === "ICC_PROFILE");
    if (wanted && marker !== 0xfe) kept.push(part);
    else if (isExif) {
      let orientation = 1;
      try {
        orientation = orientationOf(part.subarray(4));
      } catch {
        // Damaged: upright, as a viewer would take it.
      }
      if (orientation > 1 && orientation <= 8) kept.push(exifWith(orientation));
    }
    at = next;
  }
}

/** Where the picture ends: its end marker, which cannot occur inside the pixels. */
function endOfPixels(bytes: Uint8Array, from: number): number {
  for (let at = from; at < bytes.length - 1; at++) if (bytes[at] === 0xff && bytes[at + 1] === 0xd9) return at + 2;
  return bytes.length;
}

const PNG_NOTES = ["tEXt", "zTXt", "iTXt", "eXIf", "tIME"];

function cleanPng(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>[] {
  const view = viewOf(bytes);
  if (view.getUint32(0) !== 0x89504e47) throw new UncleanableFile();
  const kept = [bytes.subarray(0, 8)];
  for (let at = 8; ; ) {
    const end = at + 12 + view.getUint32(at);
    const kind = latin(bytes.subarray(at + 4, at + 8));
    if (!PNG_NOTES.includes(kind)) kept.push(bytes.subarray(at, end));
    if (kind === "IEND") return kept;
    at = end;
  }
}

function cleanWebp(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>[] {
  const view = viewOf(bytes);
  if (latin(bytes.subarray(0, 4)) !== "RIFF" || latin(bytes.subarray(8, 12)) !== "WEBP") throw new UncleanableFile();
  const head = bytes.slice(0, 12);
  const kept = [head];
  for (let at = 12; at + 8 <= bytes.length; ) {
    const kind = latin(bytes.subarray(at, at + 4));
    const size = view.getUint32(at + 4, true);
    const end = at + 8 + size + (size % 2);
    if (kind !== "EXIF" && kind !== "XMP ") {
      const part = bytes.slice(at, end);
      if (kind === "VP8X") part[8]! &= ~0x0c; // says that the two are there
      kept.push(part);
    }
    at = end;
  }
  viewOf(head).setUint32(4, kept.reduce((sum, part) => sum + part.length, 0) - 8, true);
  return kept;
}

// ─── MP4 and QuickTime ───────────────────────────────────────

interface Box {
  kind: string;
  start: number;
  /** Where its contents start. */
  inside: number;
  end: number;
}

function boxesIn(bytes: Uint8Array, from: number, to: number): Box[] {
  const view = viewOf(bytes);
  const boxes: Box[] = [];
  for (let at = from; at + 8 <= to; ) {
    let size = view.getUint32(at);
    let inside = at + 8;
    if (size === 1) {
      size = Number(view.getBigUint64(at + 8));
      inside = at + 16;
    } else if (size === 0) {
      if (at + 8 === to) break; // a closing zero, as QuickTime has
      size = to - at;
    }
    if (size < inside - at || at + size > to) throw new UncleanableFile();
    boxes.push({ kind: latin(bytes.subarray(at + 4, at + 8)), start: at, inside, end: at + size });
    at += size;
  }
  return boxes;
}

function blank(bytes: Uint8Array, box: Box): void {
  bytes.set([0x66, 0x72, 0x65, 0x65], box.start + 4); // "free"
  bytes.fill(0, box.inside, box.end);
}

const NOTES = ["udta", "meta", "uuid"];
/** Picture, sound and subtitles. Other tracks say where the camera was, among other things. */
const TRACKS = ["vide", "soun", "sbtl", "subt", "text", "clcp"];

/** Where the contents of a track are in the file. */
function* samplesOf(bytes: Uint8Array, table: Box): Generator<[number, number]> {
  const view = viewOf(bytes);
  const parts = new Map(boxesIn(bytes, table.inside, table.end).map((b) => [b.kind, b.inside + 4]));
  const [sizes, chunks, wide, groups] = [parts.get("stsz"), parts.get("stco"), parts.get("co64"), parts.get("stsc")];
  const places = chunks ?? wide;
  if (sizes === undefined || places === undefined || groups === undefined) return;
  const [same, samples] = [view.getUint32(sizes), view.getUint32(sizes + 4)];
  const [chunkCount, groupCount] = [view.getUint32(places), view.getUint32(groups)];
  let sample = 0;
  let group = 0;
  for (let chunk = 0; chunk < chunkCount && sample < samples; chunk++) {
    while (group + 1 < groupCount && view.getUint32(groups + 4 + (group + 1) * 12) <= chunk + 1) group++;
    const perChunk = groupCount > 0 ? view.getUint32(groups + 8 + group * 12) : 0;
    const start = wide === undefined || chunks !== undefined ? view.getUint32(places + 4 + chunk * 4) : Number(view.getBigUint64(places + 4 + chunk * 8));
    let length = 0;
    for (let i = 0; i < perChunk && sample < samples; i++, sample++) length += same || view.getUint32(sizes + 8 + sample * 4);
    yield [start, start + length];
  }
}

/** Blanks the notes in `moov` and returns where in the file the contents of the tracks it dropped are. */
function cleanMovie(movie: Uint8Array): [number, number][] {
  const dropped: [number, number][] = [];
  const find = (box: Box, ...path: string[]): Box | undefined => {
    let found: Box | undefined = box;
    for (const kind of path) found = found && boxesIn(movie, found.inside, found.end).find((b) => b.kind === kind);
    return found;
  };
  /** When it was made and last changed. */
  const undate = (box: Box | undefined) => box && movie.fill(0, box.inside + 4, box.inside + (movie[box.inside] === 1 ? 20 : 12));
  const [moov] = boxesIn(movie, 0, movie.length);
  for (const box of boxesIn(movie, moov!.inside, moov!.end)) {
    if (NOTES.includes(box.kind)) blank(movie, box);
    if (box.kind === "mvhd") undate(box);
    if (box.kind !== "trak") continue;
    const handler = find(box, "mdia", "hdlr");
    const type = handler ? latin(movie.subarray(handler.inside + 8, handler.inside + 12)) : "";
    if (!TRACKS.includes(type)) {
      const table = find(box, "mdia", "minf", "stbl");
      if (table) dropped.push(...samplesOf(movie, table));
      blank(movie, box);
      continue;
    }
    undate(find(box, "tkhd"));
    undate(find(box, "mdia", "mdhd"));
    for (const inner of boxesIn(movie, box.inside, box.end)) if (NOTES.includes(inner.kind)) blank(movie, inner);
  }
  return dropped;
}

/** `file` with the given stretches replaced by zeros or by bytes of the same length. */
function patched(file: Blob, patches: { start: number; end: number; bytes?: Uint8Array<ArrayBuffer> }[]): Blob {
  const parts: BlobPart[] = [];
  let at = 0;
  for (const { start, end, bytes } of patches.sort((a, b) => a.start - b.start)) {
    const from = Math.max(at, start);
    if (end <= from) continue;
    parts.push(file.slice(at, from), bytes ?? new Uint8Array(end - from));
    at = end;
  }
  parts.push(file.slice(at));
  return new Blob(parts, { type: file.type });
}

async function cleanMp4(file: Blob): Promise<Blob> {
  const patches: { start: number; end: number; bytes?: Uint8Array<ArrayBuffer> }[] = [];
  let found = false;
  for (let at = 0; at + 8 <= file.size; ) {
    const head = await bytesOf(file.slice(at, at + 16));
    const view = viewOf(head);
    let size = view.getUint32(0);
    if (size === 1) size = Number(view.getBigUint64(8));
    else if (size === 0) size = file.size - at;
    const kind = latin(head.subarray(4, 8));
    if (size < 8 || at + size > file.size || !/^[\w ©-]{4}$/.test(kind)) throw new UncleanableFile();
    if (kind === "moov") {
      const movie = await bytesOf(file.slice(at, at + size));
      for (const [start, end] of cleanMovie(movie)) patches.push({ start, end });
      patches.push({ start: at, end: at + size, bytes: movie });
      found = true;
    } else if (NOTES.includes(kind)) {
      const notes = await bytesOf(file.slice(at, at + size));
      blank(notes, { kind, start: 0, inside: 8, end: size });
      patches.push({ start: at, end: at + size, bytes: notes });
    }
    at += size;
  }
  if (!found) throw new UncleanableFile();
  return patched(file, patches);
}

// ─── WebM and Matroska ───────────────────────────────────────

const SEGMENT = 0x18538067;
const CLUSTER = 0x1f43b675;
const INFO = 0x1549a966;
const UNWANTED = [
  0x1254c367, // tags
  0x1941a469, // attached files
];
/** In the part about the whole file: its title, date, name and what wrote it. */
const UNWANTED_INFO = [0x7ba9, 0x4461, 0x7384, 0x5741];

interface Element {
  id: number;
  inside: number;
  /** -1 when it does not say: its contents then follow as if they were beside it. */
  size: number;
}

function elementAt(bytes: Uint8Array, at: number): Element | null {
  const first = bytes[at];
  if (first === undefined) return null;
  const idLength = Math.clz32(first) - 23;
  const lengthByte = bytes[at + idLength];
  if (idLength > 4 || lengthByte === undefined) throw new UncleanableFile();
  let id = 0;
  for (let i = 0; i < idLength; i++) id = id * 256 + bytes[at + i]!;
  const sizeLength = Math.clz32(lengthByte) - 23;
  if (sizeLength > 8 || at + idLength + sizeLength > bytes.length) throw new UncleanableFile();
  let size = lengthByte & (0xff >> sizeLength);
  let unknown = size === 0xff >> sizeLength;
  for (let i = 1; i < sizeLength; i++) {
    const byte = bytes[at + idLength + i]!;
    size = size * 256 + byte;
    unknown &&= byte === 0xff;
  }
  return { id, inside: at + idLength + sizeLength, size: unknown ? -1 : size };
}

/** An element of this many bytes that says nothing. */
function nothing(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  bytes[0] = 0xec;
  if (length < 100) bytes[1] = 0x80 | (length - 2);
  else {
    bytes[1] = 0x01;
    let rest = length - 9;
    for (let i = 8; i > 1; i--, rest = Math.floor(rest / 256)) bytes[i] = rest % 256;
  }
  return bytes;
}

async function cleanMatroska(file: Blob): Promise<Blob> {
  const patches: { start: number; end: number; bytes: Uint8Array<ArrayBuffer> }[] = [];
  let found = false;
  for (let at = 0; at < file.size; ) {
    const element = elementAt(await bytesOf(file.slice(at, at + 12)), 0);
    if (!element) break;
    const { id, size } = element;
    const inside = at + element.inside;
    if (id === SEGMENT) found = true;
    if (id === SEGMENT || (id === CLUSTER && size < 0)) {
      at = inside;
      continue;
    }
    if (size < 0) throw new UncleanableFile();
    const end = Math.min(inside + size, file.size);
    if (UNWANTED.includes(id)) patches.push({ start: at, end, bytes: nothing(end - at) });
    if (id === INFO) {
      const info = await bytesOf(file.slice(inside, end));
      for (let i = 0; i < info.length; ) {
        const part = elementAt(info, i);
        if (!part || part.size < 0) throw new UncleanableFile();
        const after = part.inside + part.size;
        // What wrote it is required, so that one is only emptied.
        if (part.id === 0x5741) info.fill(0x20, part.inside, after);
        else if (UNWANTED_INFO.includes(part.id)) info.set(nothing(after - i), i);
        i = after;
      }
      patches.push({ start: inside, end, bytes: info });
    }
    at = end;
  }
  if (!found) throw new UncleanableFile();
  return patched(file, patches);
}
