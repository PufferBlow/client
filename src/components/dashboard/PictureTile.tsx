import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

/** The tallest a picture on its own is shown, in pixels (`max-h-80`). */
const MAX_HEIGHT = 320;
/** The longest side of a preview. One that is smaller than this is as large as its picture. */
const PREVIEW_SIDE = 32;

/** The room a picture will take once it is here, from its preview: the same shape, and as large as it is shown. */
function roomFor(preview: { width: number; height: number }): CSSProperties {
  const { width, height } = preview;
  const shown = Math.max(width, height) < PREVIEW_SIDE ? height : MAX_HEIGHT;
  return { width: Math.round((shown * width) / height), maxWidth: "100%", aspectRatio: `${width} / ${height}` };
}

interface PictureTileProps {
  src: string;
  /** A tiny copy the server made, shown blurred until the picture has loaded. */
  preview?: string;
  alt: string;
  title?: string;
  /** On its own, so it keeps its proportions; otherwise it fills the tile it is in. */
  single: boolean;
}

/** A picture in a message. Until it has loaded, its preview holds its place, so the chat does not jump when it arrives. */
export function PictureTile({ src, preview, alt, title, single }: PictureTileProps) {
  const picture = useRef<HTMLImageElement>(null);
  const [waiting, setWaiting] = useState(preview !== undefined);
  const [room, setRoom] = useState<CSSProperties>();
  const done = () => setWaiting(false);

  // One the browser still has is there at once: no preview, not even for a moment.
  useLayoutEffect(() => {
    if (picture.current?.complete && picture.current.naturalWidth > 0) done();
  }, []);

  const filling = waiting && (!single || room);
  const size = filling ? "absolute inset-0 h-full w-full object-cover" : single ? "block max-h-80 max-w-full" : "block h-full w-full object-cover";
  return (
    <span className={`relative block overflow-hidden ${single ? "" : "h-full w-full"}`} style={waiting && single ? room : undefined}>
      {waiting && (
        <img
          src={preview}
          alt=""
          aria-hidden="true"
          draggable={false}
          onLoad={(e) => setRoom(roomFor({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }))}
          // Slightly enlarged, so the blur does not fade out at the edges.
          className="absolute inset-0 h-full w-full scale-110 object-cover blur-lg"
        />
      )}
      <img ref={picture} src={src} alt={alt} title={title} loading="lazy" draggable={false} onLoad={done} onError={done} className={size} />
    </span>
  );
}
