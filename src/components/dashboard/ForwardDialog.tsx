import { elsewhere, personName } from "../../lib/personName";
import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, Hash, Lock, Search, Send, X } from "lucide-react";
import { Button, Command, CommandInput, CommandItem, CommandList, Dialog, DialogContent, DialogTitle, Input, LoadingState } from "@pufferblow/spines";
import { useCustomEmoji } from "../../features/catalog/customEmojiContext";
import { useChannels } from "../../features/channels/hooks";
import { hasText } from "../../features/channels/types";
import { peerHandle, type ForwardTarget } from "../../features/dms/api";
import { useConversations } from "../../features/dms/hooks";
import { useForward, type ForwardProgress } from "../../features/messages/forward";
import type { Message } from "../../features/messages/types";
import { useServerInfo } from "../../features/server/hooks";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { replaceShortcodes } from "../../lib/shortcodes";
import { showToast } from "../../lib/toast";
import { classifyAuthError } from "../../utils/authErrors";
import { Avatar } from "./Avatar";
import { MessageQuote } from "./MessageQuote";

/** As many places as one forward goes to at once. */
export const MAX_DESTINATIONS = 5;

/** The address of someone on another server: `name@host`. */
const REMOTE_HANDLE = /^[^@\s]+@[^@\s]+\.[^@\s]+$|^[^@\s]+@localhost(:\d+)?$/i;

type Section = "Channels" | "Direct messages" | "People" | "On another server";

interface Destination {
  /** `channel:<id>`, or `dm:<peer>`: the same person is one destination however they were found. */
  id: string;
  section: Section;
  /** What it is matched by when searching. */
  name: string;
  /** How it is written in a sentence. */
  label: string;
  detail?: string;
  icon: ReactNode;
  target: ForwardTarget;
}

const SECTIONS: Section[] = ["On another server", "Channels", "Direct messages", "People"];

const isPublicChannel = (d: Destination, privateIds: ReadonlySet<string>) => "channelId" in d.target && !privateIds.has(d.target.channelId);

/**
 * Passes a message on to channels and people, several at once, with an optional note posted after it. It arrives as
 * the sender's own message, marked as forwarded, without saying who wrote it or where.
 */
export function ForwardDialog({ message, onClose, onForwarded }: { message: Message; onClose: () => void; onForwarded?: (text: string) => void }) {
  const { data: channels } = useChannels();
  const { data: conversations, isPending: loadingConversations } = useConversations();
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();
  const { data: server } = useServerInfo();
  const { byAlias } = useCustomEmoji();
  const forward = useForward();

  const [query, setQuery] = useState("");
  const [active, setActive] = useState("");
  const [chosen, setChosen] = useState<Destination[]>([]);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const progress = useRef(new Map<string, ForwardProgress>());
  /** Once some of it has gone out, the note is settled: changing it would send different ones. */
  const [partlySent, setPartlySent] = useState(false);

  const all = useMemo<Destination[]>(() => {
    const talking = new Set<string>();
    const person = (section: Section, p: { id: string; username: string; host: string; avatarUrl: string | null }): Destination => {
      const peer = peerHandle({ username: p.username, host: p.host }, me?.origin_server);
      const shown = personName(p, me?.origin_server);
      return {
        id: `dm:${peer}`,
        section,
        name: shown,
        label: shown,
        detail: elsewhere(p.host, me?.origin_server) ?? undefined,
        icon: <Avatar name={shown} src={p.avatarUrl} seed={p.id} size={28} />,
        target: { peer },
      };
    };
    const dms = (conversations ?? []).map((c) => person("Direct messages", { id: c.peerUserId, username: c.peerUsername, host: c.peerHost, avatarUrl: c.peerAvatarUrl }));
    dms.forEach((d) => talking.add(d.id));
    return [
      ...(channels ?? []).filter(hasText).map((c): Destination => {
        const Icon = c.is_private ? Lock : Hash;
        return {
          id: `channel:${c.channel_id}`,
          section: "Channels",
          name: c.channel_name,
          label: `#${c.channel_name}`,
          icon: (
            <span className="grid size-7 place-items-center rounded-full bg-text/[0.07] text-text-tertiary">
              <Icon size={14} aria-hidden="true" />
            </span>
          ),
          target: { channelId: c.channel_id },
        };
      }),
      ...dms,
      ...(users ?? [])
        .filter((u) => u.user_id !== me?.user_id && u.membership_status !== "kicked")
        .map((u) => person("People", { id: u.user_id, username: u.username, host: u.origin_server ?? "", avatarUrl: u.avatar_url }))
        .filter((d) => !talking.has(d.id)),
    ];
  }, [channels, conversations, users, me]);

  const results = useMemo<Destination[]>(() => {
    const q = query.trim().replace(/^[#@]/, "").toLowerCase();
    if (!q) return all;
    const address = query.trim();
    const id = `dm:${address}`;
    const typed: Destination[] =
      REMOTE_HANDLE.test(address) && !all.some((d) => d.id.toLowerCase() === id.toLowerCase())
        ? [
            {
              id,
              section: "On another server",
              name: address,
              label: address,
              icon: <Avatar name={address} src={null} seed={address} size={28} />,
              target: { peer: address },
            },
          ]
        : [];
    const matches = all.filter((d) => d.name.toLowerCase().includes(q) || d.id.slice(3).toLowerCase() === q);
    const starts = (d: Destination) => Number(!d.name.toLowerCase().startsWith(q));
    return [...typed, ...matches.sort((a, b) => starts(a) - starts(b))];
  }, [all, query]);

  const full = chosen.length >= MAX_DESTINATIONS;
  const isChosen = (id: string) => chosen.some((d) => d.id === id);
  const toggle = (destination: Destination) => {
    if (sending) return;
    setFailure(null);
    setChosen((now) => {
      if (now.some((d) => d.id === destination.id)) return now.filter((d) => d.id !== destination.id);
      return now.length >= MAX_DESTINATIONS ? now : [...now, destination];
    });
  };

  // Something said in private is easy to pass on to everyone by accident.
  const privateIds = useMemo(() => new Set((channels ?? []).filter((c) => c.is_private).map((c) => c.channel_id)), [channels]);
  const fromPrivate = channels !== undefined && (privateIds.has(message.channelId) || !channels.some((c) => c.channel_id === message.channelId));
  const exposedTo = fromPrivate ? chosen.filter((d) => isPublicChannel(d, privateIds)) : [];

  const send = async () => {
    if (chosen.length === 0 || sending) return;
    setSending(true);
    setFailure(null);
    const text = replaceShortcodes(note.trim(), new Set(byAlias.keys()));
    const failed: { destination: Destination; error: unknown }[] = [];
    // One after another, so a server that limits how fast someone posts isn't hit all at once.
    for (const destination of chosen) {
      let state = progress.current.get(destination.id);
      if (!state) progress.current.set(destination.id, (state = { forwarded: false, nonce: crypto.randomUUID() }));
      try {
        await forward(message.id, destination.target, text, state);
      } catch (error) {
        failed.push({ destination, error });
      }
    }
    setSending(false);
    const [first] = failed;
    if (!first) {
      const done = chosen.length === 1 ? `Forwarded to ${chosen[0]!.label}.` : `Forwarded to ${chosen.length} places.`;
      if (onForwarded) onForwarded(done);
      else showToast(done);
      onClose();
      return;
    }
    // What arrived is done with; only what didn't stays chosen, to try again.
    setChosen(failed.map((f) => f.destination));
    setPartlySent(failed.length < chosen.length || failed.some((f) => progress.current.get(f.destination.id)?.forwarded));
    const names = failed.map((f) => f.destination.label).join(", ");
    const what = failed.every((f) => progress.current.get(f.destination.id)?.forwarded) ? "The message arrived, but your note didn't reach" : "Couldn't forward to";
    setFailure(`${what} ${names}. ${classifyAuthError(first.error, "Try again.").message}`);
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // An empty field and Backspace takes back the last choice, as in an address line.
    if (e.key === "Backspace" && !query && chosen.length > 0) toggle(chosen[chosen.length - 1]!);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !sending && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        overlayClassName="z-[60]"
        className="flex h-[min(620px,100%)] max-w-[440px] flex-col overflow-hidden p-0"
      >
        <header className="flex items-center justify-between pb-3 pl-5 pr-3 pt-4">
          <DialogTitle>Forward message</DialogTitle>
          <Button
            variant="plain"
            type="button"
            aria-label="Cancel"
            title="Cancel"
            onClick={onClose}
            disabled={sending}
            className="grid size-8 place-items-center rounded-md border-0 bg-transparent text-text-tertiary hover:bg-text/10 hover:text-text disabled:opacity-40"
          >
            <X size={18} aria-hidden="true" />
          </Button>
        </header>

        {/* The ranking is ours, so cmdk only moves the selection. */}
        <Command label="Where to forward it" shouldFilter={false} loop value={active} onValueChange={setActive} className="min-h-0 flex-1">
          <div className="mx-5 flex min-h-10 shrink-0 flex-wrap items-center gap-1.5 rounded-lg bg-background-secondary px-3 py-1.5">
            <Search size={15} aria-hidden="true" className="shrink-0 text-text-muted" />
            {chosen.map((d) => (
              <Button
                key={d.id}
                variant="plain"
                type="button"
                disabled={sending}
                aria-label={`Remove ${d.label}`}
                onClick={() => toggle(d)}
                className="flex h-6 max-w-40 items-center gap-1 rounded-md border-0 bg-text/10 pl-2 pr-1 text-xs font-semibold text-text hover:bg-text/20"
              >
                <span className="truncate">{d.label}</span>
                <X size={12} aria-hidden="true" className="shrink-0 text-text-tertiary" />
              </Button>
            ))}
            <CommandInput
              autoFocus
              value={query}
              onValueChange={(next) => {
                setQuery(next);
                setActive("");
              }}
              onKeyDown={onSearchKey}
              disabled={sending}
              placeholder={chosen.length > 0 ? "Add another" : "Search, or type name@server"}
              className="h-6 w-0 min-w-24 flex-1 border-0 p-0 text-sm"
            />
          </div>

          <CommandList label="Destinations" aria-multiselectable="true" className="mt-2 max-h-none min-h-0 flex-1 px-2.5 py-0">
            {results.length === 0 &&
              (loadingConversations ? (
                <LoadingState message="Loading…" className="px-2.5 py-3" />
              ) : (
                <p className="m-0 px-2.5 py-3 text-sm text-text-tertiary">
                  {query.trim() ? "Nothing by that name. For someone on another server, type their whole address: name@server." : "There is nowhere to forward this to yet."}
                </p>
              ))}
            {SECTIONS.map((section) => {
              const rows = results.filter((d) => d.section === section);
              if (rows.length === 0) return null;
              return (
                <div key={section} role="group" aria-label={section} className="pb-2">
                  <h3 aria-hidden="true" className="pb-section-label m-0 px-2.5 pb-1 pt-1.5">
                    {section}
                  </h3>
                  {rows.map((d) => {
                    const on = isChosen(d.id);
                    return (
                      <CommandItem
                        key={d.id}
                        value={d.id}
                        onSelect={() => toggle(d)}
                        disabled={sending || (full && !on)}
                        aria-checked={on}
                        className="h-11 gap-3 text-text data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-45 data-[selected=true]:bg-text/[0.07]"
                      >
                        {d.icon}
                        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
                          <span className="truncate">{d.name}</span>
                          {d.detail && <span className="truncate text-xs text-text-muted">{d.detail}</span>}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`grid size-5 shrink-0 place-items-center rounded-full ${on ? "bg-primary text-on-primary" : "shadow-[inset_0_0_0_1.5px_var(--color-text-faint)]"}`}
                        >
                          {on && <Check size={13} strokeWidth={3} />}
                        </span>
                      </CommandItem>
                    );
                  })}
                </div>
              );
            })}
          </CommandList>
        </Command>

        <form
          className="flex shrink-0 flex-col gap-2.5 border-t border-border-secondary px-5 pb-5 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <MessageQuote message={message} />
          {exposedTo.length > 0 && (
            <p role="status" className="pb-warning m-0 flex items-center gap-1.5">
              <Lock size={13} aria-hidden="true" className="shrink-0" />
              <span>
                This comes from a private conversation. Everyone in {exposedTo.map((d) => d.label).join(", ")} will see it.
              </span>
            </p>
          )}
          {failure && (
            <p role="alert" className="pb-error m-0">
              {failure}
            </p>
          )}
          {full && <p role="status" className="pb-meta m-0">You can forward to {MAX_DESTINATIONS} places at a time.</p>}
          <div className="flex items-center gap-2">
            <Input
              variant="plain"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={sending || partlySent}
              maxLength={server?.max_message_length ?? undefined}
              placeholder="Add a note (optional)"
              aria-label="Add a note"
              className="h-10 min-w-0 flex-1 rounded-lg border-0 bg-background-secondary px-3 text-sm text-text outline-none placeholder:text-text-muted disabled:opacity-60"
            />
            <Button type="submit" loading={sending} disabled={chosen.length === 0} className="h-10">
              {!sending && <Send size={15} aria-hidden="true" />}
              {chosen.length > 1 ? `Forward (${chosen.length})` : "Forward"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
