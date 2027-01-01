import { describe, expect, it } from "vitest";
import { markDisplayP3, pictureColours } from "./inspect";

const bytes = (...parts: (string | number[])[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));
const u16 = (n: number) => [n >> 8, n & 255];
const u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 65535)];
const little = (n: number) => u32(n).reverse();

const segment = (marker: number, content: Uint8Array) => [0xff, marker, ...u16(content.length + 2), ...content];
const profile = (name: string) => segment(0xe2, bytes("ICC_PROFILE\0", [1, 1], "....desc", [...name].flatMap((c) => [0, c.charCodeAt(0)])));
const frame = (components: number) => segment(0xc0, bytes([8], u16(10), u16(10), [components, 0, 0, 0]));
const jpeg = (...segments: number[][]) => bytes([0xff, 0xd8], ...segments, [0xff, 0xda]);

const chunk = (kind: string, content: string) => [...u32(content.length), ...bytes(kind, content), 0, 0, 0, 0];
const png = (...chunks: number[][]) => bytes([0x89], "PNG\r\n", [0x1a], "\n", ...chunks, chunk("IDAT", "x"));

const webp = (flags: number, rest: Uint8Array = bytes()) => bytes("RIFF", little(0), "WEBPVP8X", little(10), [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0], [...rest]);
const webpProfile = (name: string) => bytes("ICCP", little(name.length), name);

describe("pictureColours", () => {
  it.each([
    ["a JPEG without a profile", jpeg(frame(3)), "srgb"],
    ["an sRGB JPEG", jpeg(profile("sRGB IEC61966-2.1"), frame(3)), "srgb"],
    ["a phone's JPEG", jpeg(segment(0xe1, bytes("Exif\0\0")), profile("Display P3"), frame(3)), "display-p3"],
    ["a PNG", png(chunk("IHDR", "x")), "srgb"],
    ["a screenshot from a Mac", png(chunk("iCCP", "Display P3\0\0zz")), "display-p3"],
    ["a plain WebP", bytes("RIFF", little(0), "WEBPVP8 "), "srgb"],
    ["a WebP with transparency", webp(0x10), "srgb"],
    ["a WebP with a profile", webp(0x20, webpProfile("sRGB")), "srgb"],
  ])("converts %s", (_, file, colours) => {
    expect(pictureColours(file)).toBe(colours);
  });

  it.each([
    ["a JPEG in colours a canvas lacks", jpeg(profile("Adobe RGB (1998)"), frame(3))],
    ["a CMYK JPEG", jpeg(frame(4))],
    ["a PNG with an unknown profile", png(chunk("iCCP", "ICC Profile\0\0zz"))],
    ["an animated PNG", png(chunk("acTL", "12345678"))],
    ["an animated WebP", webp(0x02)],
    ["a file cut short", jpeg(frame(3)).subarray(0, 12)],
    ["something else", bytes("GIF89a, or anything")],
    ["nothing", bytes()],
  ])("leaves %s to the server", (_, file) => {
    expect(pictureColours(file)).toBeNull();
  });
});

describe("markDisplayP3", () => {
  it("changes the primaries and nothing else", () => {
    const avif = bytes("....colrnclx", u16(1), u16(13), u16(6), [0x80]);
    markDisplayP3(avif);
    expect(avif).toEqual(bytes("....colrnclx", u16(12), u16(13), u16(6), [0x80]));
  });

  it("refuses a file that does not say", () => {
    expect(() => markDisplayP3(bytes("nothing here"))).toThrow();
  });
});
