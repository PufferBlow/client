import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { LoadingState, Dialog, DialogContent, DialogTitle, Button, fishUrl, Input } from "@pufferblow/spines";
import { ChevronLeft, ChevronRight, Download, Forward, Hash, Loader2, Play, Send, X, ZoomIn, ZoomOut } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useChannels } from "../../features/channels/hooks";
import { hasText } from "../../features/channels/types";
import { forwardMessage, peerHandle, type ForwardTarget } from "../../features/dms/api";
import { useConversations } from "../../features/dms/hooks";
import { dmKeys } from "../../features/dms/keys";
import { conversationFor, rememberOutgoing } from "../../features/dms/outgoing";
import { useMyProfile } from "../../features/users/hooks";
import { displayName, downloadFile, formatBytes } from "../../lib/files";
import { classifyAuthError } from "../../utils/authErrors";
import { Avatar } from "../dashboard/Avatar";
import { PufferLoader } from "./PufferLoader";
import { VideoPlayer } from "./VideoPlayer";

export interface ViewerItem {
  /** Absolute URL. */
  href: string;
  filename: string;
  type: string;
  kind: "image" | "video";
  /** What it shows, when the sender wrote it (read out in place of the file name). */
  description?: string;
}

interface MediaViewerProps {
  /** The message the media belongs to; forwarding sends the whole message. */
  messageId: string;
  items: ViewerItem[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** Who posted it, shown top left. */
  author: { name: string; avatarUrl: string | null };
  sentAt: string;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.5;
/** What a click on the picture zooms to. */
const CLICK_ZOOM = 2.5;
/** Moving less than this between press and release is a click, not a drag. */
const CLICK_SLOP = 4;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const toolButton =
  "grid size-9 shrink-0 place-items-center rounded-md border-0 bg-transparent text-white/75 outline-none transition-colors hover:bg-white/12 hover:text-white focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent";

function ToolButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Button variant="plain" type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={toolButton}>
      {children}
    </Button>
  );
}

const formatSent = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return date.toDateString() === new Date().toDateString() ? `Today at ${time}` : `${date.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}, ${time}`;
};

interface View {
  zoom: number;
  x: number;
  y: number;
}
const FITTED: View = { zoom: MIN_ZOOM, x: 0, y: 0 };

/** An image fitted to the stage. A click zooms in on that spot and back out, the wheel zooms towards the pointer, and a zoomed image can be dragged as far as its edges. */
function ImageStage({ item, view, onView, stage }: { item: ViewerItem; view: View; onView: (view: View) => void; stage: RefObject<HTMLDivElement | null> }) {
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; from: View; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const name = displayName(item.filename);

  /** `next`, with the picture kept from being dragged off the stage. */
  const settle = useCallback(
    (next: View): View => {
      const zoom = clamp(next.zoom, MIN_ZOOM, MAX_ZOOM);
      const [img, box] = [image.current, stage.current];
      if (zoom === MIN_ZOOM || !img || !box) return zoom === MIN_ZOOM ? FITTED : { ...next, zoom };
      const roomX = Math.max(0, (img.offsetWidth * zoom - box.clientWidth) / 2);
      const roomY = Math.max(0, (img.offsetHeight * zoom - box.clientHeight) / 2);
      return { zoom, x: clamp(next.x, -roomX, roomX), y: clamp(next.y, -roomY, roomY) };
    },
    [stage],
  );

  /** Zoom so that what is under the pointer stays under it. */
  const zoomAt = useCallback(
    (zoom: number, clientX: number, clientY: number) => {
      const box = stage.current?.getBoundingClientRect();
      if (!box) return;
      const to = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
      const px = clientX - (box.left + box.width / 2);
      const py = clientY - (box.top + box.height / 2);
      const ratio = to / view.zoom;
      onView(settle({ zoom: to, x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio }));
    },
    [onView, settle, stage, view],
  );

  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); // a pinch on a trackpad would otherwise zoom the whole page
      zoomAt(view.zoom * Math.exp(-clamp(e.deltaY, -200, 200) * 0.0025), e.clientX, e.clientY);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [stage, view.zoom, zoomAt]);

  const onPointerDown = (e: ReactPointerEvent<HTMLImageElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: view, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLImageElement>) => {
    const start = drag.current;
    if (!start) return;
    const [dx, dy] = [e.clientX - start.x, e.clientY - start.y];
    if (!start.moved && Math.hypot(dx, dy) < CLICK_SLOP) return;
    start.moved = true;
    if (view.zoom === MIN_ZOOM) return;
    setDragging(true);
    onView(settle({ zoom: view.zoom, x: start.from.x + dx, y: start.from.y + dy }));
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLImageElement>) => {
    const start = drag.current;
    drag.current = null;
    setDragging(false);
    if (start && !start.moved) zoomAt(view.zoom === MIN_ZOOM ? CLICK_ZOOM : MIN_ZOOM, e.clientX, e.clientY);
  };

  if (state === "failed") return (
      <div className="flex flex-col items-center gap-3">
        <img src={fishUrl("grumpy", "rose")} alt="" draggable={false} className="size-20" />
        <p className="m-0 text-sm text-white/70">Couldn&apos;t load {name}.</p>
      </div>
    );
  return (
    <>
      {state === "loading" && <PufferLoader className="absolute" />}
      <img
        ref={image}
        src={item.href}
        alt={item.description || name}
        title={item.description}
        draggable={false}
        onLoad={() => setState("ready")}
        onError={() => setState("failed")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
        }}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, cursor: view.zoom === MIN_ZOOM ? "zoom-in" : dragging ? "grabbing" : "grab" }}
        className={`max-h-full max-w-full touch-none select-none object-contain ${dragging ? "" : "transition-transform duration-(--motion-fast)"}`}
      />
    </>
  );
}

/**
 * Full-screen view of a message's images and videos: step through them, zoom and pan an image, play a video,
 * download the file, or forward the message. Escape, the close button or a press beside the media leaves it.
 */
export function MediaViewer({ messageId, items, index, onIndexChange, onClose, author, sentAt }: MediaViewerProps) {
  const item = items[index];
  const many = items.length > 1;
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(FITTED);
  const [forwarding, setForwarding] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const isImage = item?.kind === "image";

  const go = useCallback(
    (step: number) => {
      onIndexChange((index + step + items.length) % items.length);
    },
    [index, items.length, onIndexChange],
  );

  /** From the buttons and keys: towards the middle, keeping what is in view in view. */
  const stepZoom = useCallback((step: number) => {
    setView((v) => {
      const zoom = clamp(v.zoom + step, MIN_ZOOM, MAX_ZOOM);
      return zoom === MIN_ZOOM ? FITTED : { zoom, x: (v.x * zoom) / v.zoom, y: (v.y * zoom) / v.zoom };
    });
  }, []);

  // Each item starts fitted.
  const [shownIndex, setShownIndex] = useState(index);
  if (shownIndex !== index) {
    setShownIndex(index);
    setView(FITTED);
  }

  useEffect(() => {
    if (forwarding) return; // the dialog owns the keyboard while it is open
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.target instanceof HTMLInputElement) return; // a slider of the player
      else if (event.key === "ArrowLeft" && many) go(-1);
      else if (event.key === "ArrowRight" && many) go(1);
      else if (isImage && (event.key === "+" || event.key === "=")) stepZoom(ZOOM_STEP);
      else if (isImage && event.key === "-") stepZoom(-ZOOM_STEP);
      else if (isImage && event.key === "0") setView(FITTED);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [forwarding, onClose, go, many, isImage, stepZoom]);

  // The pictures either side are fetched ahead, so stepping to them is instant.
  useEffect(() => {
    if (!many) return;
    for (const step of [1, -1]) {
      const next = items[(index + step + items.length) % items.length];
      if (next?.kind === "image") new Image().src = next.href;
    }
  }, [index, items, many]);

  useEffect(() => {
    if (!notice || downloading) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice, downloading]);

  if (!item) return null;
  const name = displayName(item.filename);

  const download = () => {
    if (downloading) return;
    setDownloading(true);
    setNotice({ text: "Downloading…", tone: "info" });
    downloadFile(item.href, name, {
      onProgress: (loaded, total) =>
        setNotice({ text: total > 0 ? `Downloading… ${Math.round((loaded / total) * 100)}%` : `Downloading… ${formatBytes(loaded)}`, tone: "info" }),
    })
      .then(() => setNotice({ text: "Downloaded", tone: "info" }))
      .catch((error: unknown) => setNotice({ text: classifyAuthError(error, "Couldn't download the file.").message, tone: "error" }))
      .finally(() => setDownloading(false));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* Escape and the arrows are read above, and the window's own title bar stays usable. */}
      <DialogContent
        plain
        aria-describedby={undefined}
        className="fixed inset-x-0 bottom-0 top-[var(--titlebar-h,0px)] z-50 flex flex-col bg-background text-white"
        overlayClassName="top-[var(--titlebar-h,0px)] bg-transparent p-0"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogTitle className="sr-only">Viewing {name}</DialogTitle>
        {/* Above the picture, which may be zoomed past the stage. */}
        <header className="z-10 flex h-16 shrink-0 items-center gap-3 px-4">
          <Avatar name={author.name} src={author.avatarUrl} size={36} />
          <div className="min-w-0 flex-1 leading-snug">
            <p className="m-0 truncate text-sm font-semibold">{author.name}</p>
            <p className="m-0 truncate text-xs text-white/60">{[formatSent(sentAt), name].filter(Boolean).join(" · ")}</p>
          </div>
          <div role="toolbar" aria-label="Attachment actions" className="flex shrink-0 items-center gap-0.5">
            {isImage && (
              <>
                <ToolButton label="Zoom out" onClick={() => stepZoom(-ZOOM_STEP)} disabled={view.zoom <= MIN_ZOOM}>
                  <ZoomOut size={18} aria-hidden="true" />
                </ToolButton>
                <Button variant="plain"
                  type="button"
                  aria-label={`Zoom ${Math.round(view.zoom * 100)}%, reset`}
                  title="Fit to window"
                  onClick={() => setView(FITTED)}
                  className={`${toolButton} w-12 text-xs tabular-nums max-sm:hidden`}
                >
                  {Math.round(view.zoom * 100)}%
                </Button>
                <ToolButton label="Zoom in" onClick={() => stepZoom(ZOOM_STEP)} disabled={view.zoom >= MAX_ZOOM}>
                  <ZoomIn size={18} aria-hidden="true" />
                </ToolButton>
                <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-white/15" />
              </>
            )}
            <ToolButton label="Forward" onClick={() => setForwarding(true)}>
              <Forward size={18} aria-hidden="true" />
            </ToolButton>
            <ToolButton label="Download" onClick={download}>
              <Download size={18} aria-hidden="true" />
            </ToolButton>
          </div>
          <ToolButton label="Close" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </ToolButton>
        </header>

        <div className="relative min-h-0 flex-1">
          <div
            ref={stage}
            className={`flex h-full items-center justify-center overflow-hidden ${many ? "px-16 max-sm:px-2" : "px-4"} ${many ? "" : "pb-6"}`}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) onClose();
            }}
          >
            {isImage ? (
              <ImageStage key={item.href} item={item} view={view} onView={setView} stage={stage} />
            ) : (
              <VideoPlayer
                key={item.href}
                src={item.href}
                label={item.description || name}
                title={item.description}
                autoPlay
                ownsKeyboard={!forwarding}
                arrowsSeek={!many}
                maxWidth={many ? "calc(100vw - 128px)" : "calc(100vw - 32px)"}
                // What is left under the header, and over the row of thumbnails or the margin in its place.
                maxHeight={`calc(100dvh - var(--titlebar-h, 0px) - ${many ? 144 : 88}px)`}
              />
            )}
          </div>
          {many && (
            <>
              <Button variant="plain" type="button" aria-label="Previous" title="Previous" onClick={() => go(-1)} className={`${toolButton} absolute left-3 top-1/2 size-10 -translate-y-1/2 bg-black/50`}>
                <ChevronLeft size={22} aria-hidden="true" />
              </Button>
              <Button variant="plain" type="button" aria-label="Next" title="Next" onClick={() => go(1)} className={`${toolButton} absolute right-3 top-1/2 size-10 -translate-y-1/2 bg-black/50`}>
                <ChevronRight size={22} aria-hidden="true" />
              </Button>
            </>
          )}
          {notice && (
            <p role="status" className={`absolute bottom-4 left-1/2 m-0 -translate-x-1/2 rounded-md bg-surface-tertiary px-3.5 py-2 text-sm shadow-popover ${notice.tone === "error" ? "text-error-text" : "text-text"}`}>
              {notice.text}
            </p>
          )}
        </div>

        {many && (
          <nav aria-label="Attachments" className="z-10 flex h-20 shrink-0 items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
            {items.map((entry, i) => (
              <Button variant="plain"
                key={`${i}:${entry.href}`}
                type="button"
                aria-label={`Show ${displayName(entry.filename)}`}
                aria-current={i === index || undefined}
                onClick={() => onIndexChange(i)}
                className={`relative size-13 shrink-0 overflow-hidden rounded-md bg-surface-secondary p-0 outline-none transition-opacity first:ml-auto last:mr-auto focus-visible:outline-2 focus-visible:outline-focus ${i === index ? "" : "opacity-50 hover:opacity-100"}`}
              >
                {entry.kind === "image" ? (
                  <img src={entry.href} alt="" className={`h-full w-full object-cover ${i === index ? "rounded-md border-2 border-white" : ""}`} />
                ) : (
                  <>
                    <video src={entry.href} preload="metadata" muted className={`h-full w-full object-cover ${i === index ? "rounded-md border-2 border-white" : ""}`} />
                    <Play size={16} fill="currentColor" aria-hidden="true" className="absolute inset-0 m-auto drop-shadow" />
                  </>
                )}
              </Button>
            ))}
          </nav>
        )}

        {forwarding && (
          <ForwardDialog
            messageId={messageId}
            onClose={() => setForwarding(false)}
            onForwarded={(recipient) => {
              setForwarding(false);
              setNotice({ text: `Forwarded to ${recipient}.`, tone: "info" });
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The server-side address of someone on another instance: `name@host`. */
const REMOTE_HANDLE = /^[^@\s]+@[^@\s]+\.[^@\s]+$|^[^@\s]+@localhost(:\d+)?$/i;

/** Picks who gets the message as a DM: someone you already talk to, or `name@server` on another instance. */
function ForwardDialog({ messageId, onClose, onForwarded }: { messageId: string; onClose: () => void; onForwarded: (recipient: string) => void }) {
  const { data, isPending, error } = useConversations();
  const { data: me } = useMyProfile();
  const queryClient = useQueryClient();
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const conversations = data ?? [];
  const { data: channelList } = useChannels();
  const channels = (channelList ?? []).filter(hasText);
  const addressValid = REMOTE_HANDLE.test(address.trim());

  /** `busyKey` marks which row shows the spinner; `recipient` is what the confirmation names. */
  const forward = async (target: ForwardTarget, busyKey: string, recipient: string) => {
    setSendingTo(busyKey);
    setFailure(null);
    try {
      const { conversationId } = await forwardMessage(messageId, target);
      if ("peer" in target) {
        // A first message to someone new isn't listed by the server until they answer.
        if (me && conversationId && !conversations.some((c) => c.id === conversationId)) {
          rememberOutgoing(me.user_id, conversationFor({ id: conversationId, peer: target.peer, myHost: me.origin_server ?? "", preview: "Forwarded message" }));
        }
        void queryClient.invalidateQueries({ queryKey: dmKeys.conversations });
      }
      onForwarded(recipient);
    } catch (err) {
      setFailure(classifyAuthError(err, "Couldn't forward the message.").message);
      setSendingTo(null);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !sendingTo && onClose()}>
      <DialogContent aria-describedby={undefined} className="max-w-sm text-text" overlayClassName="z-[60]">
        <div className="mb-1 flex items-center justify-between">
          <DialogTitle>Forward to</DialogTitle>
          <Button variant="plain" type="button" aria-label="Cancel" title="Cancel" onClick={onClose} disabled={sendingTo !== null} className="grid h-8 w-8 place-items-center rounded-lg border-0 bg-transparent text-text-secondary hover:bg-hover hover:text-text disabled:opacity-40">
            <X size={16} aria-hidden="true" />
          </Button>
        </div>
        <p className="m-0 mb-4 text-sm text-text-tertiary">Posted as a new message, with its text and attachments.</p>
        {failure && (
          <p role="alert" className="m-0 mb-2 text-sm text-error">
            {failure}
          </p>
        )}

        {channels.length > 0 && (
          <>
            <h3 className="pb-section-label m-0 pb-1 text-text-tertiary">Channels</h3>
            <ul className="-mx-2.5 mb-3 mt-0 flex max-h-40 list-none flex-col gap-0.5 overflow-y-auto p-0">
              {channels.map((channel) => (
                <li key={channel.channel_id}>
                  <Button variant="plain"
                    type="button"
                    disabled={sendingTo !== null}
                    onClick={() => void forward({ channelId: channel.channel_id }, `channel:${channel.channel_id}`, `#${channel.channel_name}`)}
                    className="flex w-full items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-sm text-text outline-none hover:bg-hover focus-visible:bg-hover disabled:opacity-50"
                  >
                    <span className="grid w-7 shrink-0 place-items-center text-text-muted">
                      <Hash size={16} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{channel.channel_name}</span>
                    {sendingTo === `channel:${channel.channel_id}` && <Loader2 size={15} aria-hidden="true" className="shrink-0 animate-spin" />}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}

        <h3 className="pb-section-label m-0 pb-1 text-text-tertiary">Direct messages</h3>
        {isPending ? (
          <LoadingState message="Loading conversations…" />
        ) : error ? (
          <p role="alert" className="m-0 py-3 text-sm text-error">
            Couldn't load your conversations.
          </p>
        ) : conversations.length === 0 ? (
          <p className="m-0 py-3 text-sm text-text-secondary">No conversations yet. Enter an address below.</p>
        ) : (
          <ul className="-mx-2.5 my-0 flex max-h-56 list-none flex-col gap-0.5 overflow-y-auto p-0">
            {conversations.map((conversation) => {
              const peer = peerHandle({ username: conversation.peerUsername, host: conversation.peerHost }, me?.origin_server);
              const remote = peer.includes("@");
              return (
                <li key={conversation.id}>
                  <Button variant="plain"
                    type="button"
                    disabled={sendingTo !== null}
                    onClick={() => void forward({ peer }, peer, conversation.peerUsername)}
                    className="flex w-full items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-sm text-text outline-none hover:bg-hover focus-visible:bg-hover disabled:opacity-50"
                  >
                    <Avatar name={conversation.peerUsername} src={conversation.peerAvatarUrl} seed={conversation.peerUserId} size={28} />
                    <span className="min-w-0 flex-1 truncate">
                      {conversation.peerUsername}
                      {remote && <span className="ml-1.5 text-xs text-text-muted">@{conversation.peerHost}</span>}
                    </span>
                    {sendingTo === peer && <Loader2 size={15} aria-hidden="true" className="shrink-0 animate-spin" />}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        <form
          className="mt-4 flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const peer = address.trim();
            if (addressValid && sendingTo === null) void forward({ peer }, peer, peer);
          }}
        >
          <Input variant="plain"
            type="text"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            disabled={sendingTo !== null}
            placeholder="name@other-server.example"
            aria-label="Address on another server"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="min-w-0 flex-1 h-9 rounded-md border-0 bg-surface-secondary px-3 text-sm text-text outline-none placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-focus"
          />
          <Button variant="plain"
            type="submit"
            aria-label="Forward to this address"
            title="Forward to this address"
            disabled={!addressValid || sendingTo !== null}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border-0 bg-primary text-on-primary outline-none hover:brightness-110 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sendingTo !== null && sendingTo === address.trim() ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <Send size={16} aria-hidden="true" />}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
