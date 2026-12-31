import { LoadingState, Button, Popover, PopoverTrigger, PopoverContent } from "@pufferblow/spines";
import { useState } from "react";
import { Pin, PinOff } from "lucide-react";
import { usePins } from "../../features/channels/pins";
import { useReadTags } from "../../features/channels/useReadTags";
import { withTagWords } from "../../lib/channelTags";
import type { Message } from "../../features/messages/types";
import { classifyAuthError } from "../../utils/authErrors";
import { ApiError } from "../../services/api";
import { Avatar } from "./Avatar";

const when = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString([], { month: "short", day: "numeric" });
};

/**
 * The pin button in a channel header and the list it opens. Choosing a pinned message takes you to it
 * (when it is loaded). Moderators can unpin from here too.
 */
export function PinnedMessages({
  channelId,
  onJump,
  canUnpin,
  onUnpin,
  dm = false,
  people,
}: {
  channelId: string;
  /** The id is a direct-message conversation's: either person may unpin, and the empty text says so. */
  dm?: boolean;
  /** What to call the authors, where that is not the name their messages are signed with. */
  people?: readonly { id: string; name: string }[];
  onJump: (message: Message) => void;
  canUnpin: boolean;
  onUnpin: (messageId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  // Fetched once the list is first opened, then kept fresh by the realtime pin events.
  const [wanted, setWanted] = useState(false);
  const { data, isPending, error } = usePins(channelId, wanted, dm);
  const count = data?.pins.length ?? 0;
  const readTag = useReadTags((data?.pins ?? []).map((p) => p.message.text).join("\n"));
  const authorOf = (message: Message) => people?.find((p) => p.id === message.authorId)?.name ?? message.authorName;

  const unsupported = error instanceof ApiError && (error.status === 404 || error.status === 405);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setWanted(true);
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
      <Button
        variant="plain"
        type="button"
        aria-label={count > 0 ? `Pinned messages, ${count}` : "Pinned messages"}
        title="Pinned messages"
        className={`grid h-8 w-8 place-items-center rounded-md transition-colors duration-(--motion-fast) hover:bg-surface-secondary hover:text-text focus-visible:outline-2 focus-visible:outline-focus ${open ? "bg-surface-secondary text-text" : "text-text-tertiary"}`}
      >
        <Pin size={17} aria-hidden="true" />
      </Button>
      </PopoverTrigger>
        <PopoverContent aria-label="Pinned messages" align="end" sideOffset={8} className="z-30 flex max-h-[420px] w-[min(380px,calc(100vw-48px))] flex-col overflow-hidden">
          <h2 className="pb-section-label m-0 px-4 pb-2 pt-3.5 text-text-tertiary">Pinned messages{count > 0 ? ` — ${count}` : ""}</h2>
          <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">
            {isPending && wanted ? (
              <LoadingState message="Loading…" className="px-2 py-2" />
            ) : unsupported ? (
              <p className="pb-meta m-0 px-3 py-4 text-center text-sm">This instance does not support pins yet.</p>
            ) : error ? (
              <p role="alert" className="pb-error m-0 px-3 py-4 text-center">
                {classifyAuthError(error, "Couldn't load the pins.").message}
              </p>
            ) : count === 0 ? (
              <div className="flex flex-col items-center gap-1.5 px-4 py-6 text-center">
                <Pin size={22} aria-hidden="true" className="text-text-muted" />
                <p className="m-0 text-sm text-text">Nothing is pinned yet</p>
                <p className="pb-meta m-0 text-xs">{dm ? "Either of you can pin a message from its menu." : "Moderators can pin a message from its menu."}</p>
              </div>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {data!.pins.map(({ message, pinnedAt }) => (
                  <li key={message.id} className="group/pin relative">
                    <Button variant="plain"
                      type="button"
                      onClick={() => {
                        onJump(message);
                        setOpen(false);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-md border-0 bg-transparent p-2.5 text-left hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus"
                    >
                      <Avatar name={authorOf(message)} src={message.authorAvatarUrl} seed={message.authorId} size={28} ringColor="var(--color-surface-tertiary)" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="pb-username text-sm">{authorOf(message)}</span>
                          <span className="pb-timestamp">{when(message.sentAt)}</span>
                        </span>
                        <span className="line-clamp-3 block break-words text-sm leading-snug text-text-body">
                          {withTagWords(message.text, readTag) || (message.attachments.length > 0 ? `${message.attachments.length} attachment${message.attachments.length === 1 ? "" : "s"}` : "")}
                        </span>
                        {pinnedAt && <span className="pb-meta mt-0.5 block text-xs">Pinned {when(pinnedAt)}</span>}
                      </span>
                    </Button>
                    {canUnpin && (
                      <Button variant="plain"
                        type="button"
                        aria-label={`Unpin the message from ${authorOf(message)}`}
                        title="Unpin"
                        onClick={() => onUnpin(message.id)}
                        className="absolute right-2 top-2 hidden size-7 place-items-center rounded-md bg-surface-secondary text-text-tertiary hover:text-text group-focus-within/pin:grid group-hover/pin:grid"
                      >
                        <PinOff size={14} aria-hidden="true" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </PopoverContent>
    </Popover>
  );
}
