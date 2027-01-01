/**
 * What a picture's own bytes say about converting it. Only the parts before the pixels are read, and anything
 * that is not understood is left to the server, which can handle every kind.
 */

/** The colours to convert a picture in, or null when it has to go up as it is. */
export type PictureColours = PredefinedColorSpace | null;

const text = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

/** A colour profile names itself, in one or two bytes a letter. Only the ones a canvas can draw in are of use here. */
function coloursOf(profile: Uint8Array): PictureColours {
  const words = text(profile).replaceAll("\0", "");
  if (words.includes("Display P3")) return "display-p3";
  return words.includes("sRGB") ? "srgb" : null;
}

export function pictureColours(bytes: Uint8Array): PictureColours {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (view.getUint16(0) === 0xffd8) return jpeg(bytes, view);
    if (view.getUint32(0) === 0x89504e47) return png(bytes, view);
    if (text(bytes.subarray(0, 4)) === "RIFF" && text(bytes.subarray(8, 12)) === "WEBP") return webp(bytes, view);
  } catch {
    // Cut short or not what it claims to be.
  }
  return null;
}

function jpeg(bytes: Uint8Array, view: DataView): PictureColours {
  let colours: PictureColours = "srgb";
  for (let at = 2; ; ) {
    if (view.getUint8(at) !== 0xff) return null;
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at += 1; // padding
      continue;
    }
    if (marker === 0xda) return colours; // the pixels start
    const end = at + 2 + view.getUint16(at + 2);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame && view.getUint8(at + 9) > 3) return null; // CMYK
    if (marker === 0xe2 && text(bytes.subarray(at + 4, at + 15)) === "ICC_PROFILE") {
      // A profile too long for one part: the name is in the first.
      if (view.getUint8(at + 16) === 1) colours = coloursOf(bytes.subarray(at + 18, end));
      if (!colours) return null;
    }
    at = end;
  }
}

function png(bytes: Uint8Array, view: DataView): PictureColours {
  let colours: PictureColours = "srgb";
  for (let at = 8; ; ) {
    const length = view.getUint32(at);
    const kind = text(bytes.subarray(at + 4, at + 8));
    if (kind === "IDAT") return colours;
    if (kind === "acTL" || kind === "cICP") return null; // it moves, or its colours are described in another way
    if (kind === "iCCP") {
      // The profile is compressed, but the name it is filed under is not.
      const content = bytes.subarray(at + 8, at + 8 + length);
      colours = coloursOf(content.subarray(0, content.indexOf(0)));
      if (!colours) return null;
    }
    at += 12 + length;
  }
}

function webp(bytes: Uint8Array, view: DataView): PictureColours {
  if (text(bytes.subarray(12, 16)) !== "VP8X") return "srgb";
  const flags = view.getUint8(20);
  if (flags & 0x02) return null; // it moves
  if (!(flags & 0x20)) return "srgb";
  if (text(bytes.subarray(30, 34)) !== "ICCP") return null;
  return coloursOf(bytes.subarray(38, 38 + view.getUint32(34, true)));
}

/** Marks an AVIF made from Display P3 pixels as such. The encoder takes everything for sRGB. */
export function markDisplayP3(avif: Uint8Array): void {
  const at = text(avif.subarray(0, 1024)).indexOf("colrnclx");
  if (at < 0) throw new Error("The picture does not say what its colours are");
  avif[at + 8] = 0;
  avif[at + 9] = 12; // the primaries of Display P3; the rest is the same as for sRGB
}
