import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PictureTile } from "./PictureTile";

const tile = (props: Partial<Parameters<typeof PictureTile>[0]> = {}) => render(<PictureTile src="/p" preview="/p?variant=lqip" alt="A harbour" single {...props} />);
const previewOf = (container: HTMLElement) => container.querySelector<HTMLImageElement>('img[src="/p?variant=lqip"]');

/** The preview arrives, at this size. */
function arrive(preview: HTMLImageElement, naturalWidth: number, naturalHeight: number) {
  Object.defineProperties(preview, { naturalWidth: { value: naturalWidth }, naturalHeight: { value: naturalHeight } });
  fireEvent.load(preview);
}

afterEach(() => vi.restoreAllMocks());

describe("PictureTile", () => {
  it.each([
    ["has loaded", fireEvent.load],
    ["cannot be loaded", fireEvent.error],
  ])("shows the preview until the picture %s", (_, happen) => {
    const { container } = tile();
    expect(previewOf(container)).toHaveAttribute("aria-hidden", "true");
    happen(screen.getByRole("img", { name: "A harbour" }));
    expect(previewOf(container)).toBeNull();
  });

  it("keeps the room a picture on its own will take, and then lets it decide", () => {
    const { container } = tile();
    const place = container.firstElementChild as HTMLElement;
    arrive(previewOf(container)!, 32, 16);
    expect(place).toHaveStyle({ width: "640px", maxWidth: "100%" });
    fireEvent.load(screen.getByRole("img", { name: "A harbour" }));
    expect(place).not.toHaveAttribute("style", expect.stringContaining("width"));
  });

  it("does not enlarge a tiny picture", () => {
    const { container } = tile();
    arrive(previewOf(container)!, 20, 10);
    expect(container.firstElementChild).toHaveStyle({ width: "20px" });
  });

  it("shows no preview for a picture the browser still has, or one without", () => {
    expect(previewOf(tile({ preview: undefined }).container)).toBeNull();
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(800);
    expect(previewOf(tile().container)).toBeNull();
  });
});
