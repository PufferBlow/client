/// <reference lib="webworker" />
import createEncoder from "@jsquash/avif/codec/enc/avif_enc_simd.js";
import { defaultOptions } from "@jsquash/avif/meta";
import { markDisplayP3, pictureColours } from "./inspect";

/**
 * Makes the AVIF the server would have made of a picture: upright, at most 2048 px on a side, without metadata.
 * It answers null for a picture that should go up as it is.
 */

/** Must match `MAX_DIMENSION` in the server's `storage/images.py`, or the server does the work again. */
const MAX_DIMENSION = 2048;

/**
 * The quality and colour detail the server uses too. At speed 8 a photo takes about a second; slower settings
 * take several times as long for files of much the same size.
 */
const OPTIONS = { ...defaultOptions, quality: 85, subsample: 1, speed: 8 };

const encoder = createEncoder();

async function convert(file: File): Promise<ArrayBuffer | null> {
  const colorSpace = pictureColours(new Uint8Array(await file.arrayBuffer()));
  if (!colorSpace) return null;

  const picture = await createImageBitmap(file); // turned the right way up
  const scale = Math.min(1, MAX_DIMENSION / Math.max(picture.width, picture.height));
  const width = Math.max(1, Math.round(picture.width * scale));
  const height = Math.max(1, Math.round(picture.height * scale));
  const context = new OffscreenCanvas(width, height).getContext("2d", { colorSpace, willReadFrequently: true });
  if (!context) return null;
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, 0, 0, width, height);
  picture.close();

  const avif = (await encoder).encode(context.getImageData(0, 0, width, height).data, width, height, OPTIONS);
  if (!avif) throw new Error("The encoder gave nothing back");
  const copy = avif.slice();
  if (colorSpace === "display-p3") markDisplayP3(copy);
  return copy.buffer as ArrayBuffer;
}

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  try {
    const avif = await convert(file);
    self.postMessage({ avif }, avif ? [avif] : []);
  } catch (error) {
    self.postMessage({ avif: null, problem: error instanceof Error ? error.message : String(error) });
  }
};
