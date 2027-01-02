import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UncleanableFile, withoutMetadata } from "./metadata";

/** Made with ffmpeg and Pillow: each has a title, comment, maker, place or date in it. */
const fixture = (name: string, type: string) => new File([readFileSync(join(__dirname, "fixtures", name))], name, { type });
const textOf = async (file: Blob) => String.fromCharCode(...new Uint8Array(await file.arrayBuffer()));
const PRIVATE = /SECRET|48\.8584|2026-05/;

describe("withoutMetadata", () => {
  it.each([
    ["tagged.jpg", "image/jpeg"],
    ["tagged.png", "image/png"],
    ["tagged.webp", "image/webp"],
    ["tagged.mov", "video/quicktime"],
    ["tagged.webm", "video/webm"],
  ])("takes what it says about its maker out of %s", async (name, type) => {
    const file = fixture(name, type);
    expect(await textOf(file)).toMatch(PRIVATE);
    const clean = await withoutMetadata(file);
    expect(await textOf(clean)).not.toMatch(PRIVATE);
    expect(clean.type).toBe(type);
  });

  it("keeps which way up a photo is", async () => {
    const clean = await textOf(await withoutMetadata(fixture("tagged.jpg", "image/jpeg")));
    expect(clean).toContain("Exif\0\0MM\0*\0\0\0\b\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06");
  });

  it("moves nothing inside a video", async () => {
    for (const [name, type] of [["tagged.mov", "video/quicktime"], ["tagged.webm", "video/webm"]] as const) {
      const file = fixture(name, type);
      expect((await withoutMetadata(file)).size).toBe(file.size);
    }
  });

  it("refuses a file it can't read, rather than let it out as it is", async () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"]) {
      await expect(withoutMetadata(new File(["GPS 48.8584"], "x", { type }))).rejects.toThrow(UncleanableFile);
    }
  });

  it("leaves other files alone", async () => {
    const file = new File(["notes"], "notes.txt", { type: "text/plain" });
    expect(await withoutMetadata(file)).toBe(file);
  });
});
