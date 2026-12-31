import { personName } from "../../lib/personName";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { AtSign, Hash, Settings, Users } from "lucide-react";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList, Dialog, DialogContent, DialogTitle } from "@pufferblow/spines";
import { useChannels } from "../channels/hooks";
import { hasText } from "../channels/types";
import { conversationPath, peerHandle } from "../dms/api";
import { useConversations, useOpenDirectMessage } from "../dms/hooks";
import { useMyProfile, useUsers } from "../users/hooks";
import { setSwitcherOpen, useSwitcherOpen } from "./switcherStore";

interface Entry {
  id: string;
  label: string;
  /** What kind of place it is, shown at the end of the row. */
  kind: string;
  icon: ReactNode;
  go: () => void;
}

/** More rows than this are not read; typing narrows the list. */
const LIMIT = 12;

/** Names that start with the query come before names that merely contain it. */
function rank(entries: Entry[], query: string): Entry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries.slice(0, LIMIT);
  const starts: Entry[] = [];
  const contains: Entry[] = [];
  for (const entry of entries) {
    const label = entry.label.toLowerCase();
    if (label.startsWith(q)) starts.push(entry);
    else if (label.includes(q)) contains.push(entry);
  }
  return [...starts, ...contains].slice(0, LIMIT);
}

function Switcher() {
  const navigate = useNavigate();
  const { data: channels } = useChannels();
  const { data: conversations } = useConversations();
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();
  const openDm = useOpenDirectMessage();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("");

  // Focus goes back to where it was (the composer, usually) when the switcher closes.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const entries = useMemo<Entry[]>(() => {
    const talking = new Set((conversations ?? []).map((c) => c.peerUserId));
    return [
      ...(channels ?? []).filter(hasText).map((c) => ({
        id: `channel:${c.channel_id}`,
        label: c.channel_name,
        kind: "Channel",
        icon: <Hash size={16} />,
        go: () => navigate(`/dashboard/channels/${encodeURIComponent(c.channel_id)}`),
      })),
      ...(conversations ?? []).map((c) => ({
        id: `dm:${c.id}`,
        label: personName({ username: c.peerUsername, host: c.peerHost }, me?.origin_server),
        kind: "Direct message",
        icon: <AtSign size={16} />,
        go: () => navigate(conversationPath(c, me?.origin_server)),
      })),
      ...(users ?? [])
        .filter((u) => u.user_id !== me?.user_id && !talking.has(u.user_id) && u.membership_status !== "kicked")
        .map((u) => ({
          id: `user:${u.user_id}`,
          label: personName({ username: u.username, host: u.origin_server }, me?.origin_server),
          kind: "Person",
          icon: <AtSign size={16} />,
          go: () => openDm.mutate(peerHandle({ username: u.username, host: u.origin_server ?? "" }, me?.origin_server)),
        })),
      { id: "friends", label: "Friends", kind: "Page", icon: <Users size={16} />, go: () => navigate("/dashboard/friends") },
      { id: "settings", label: "Settings", kind: "Page", icon: <Settings size={16} />, go: () => navigate("/settings") },
    ];
  }, [channels, conversations, users, me, navigate, openDm]);

  const results = rank(entries, query);

  const choose = (entry: Entry) => {
    setSwitcherOpen(false);
    entry.go();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && setSwitcherOpen(false)}>
      <DialogContent
        aria-describedby={undefined}
        className="w-full max-w-lg overflow-hidden rounded-xl bg-surface-tertiary p-0 shadow-modal"
        overlayClassName="top-[var(--titlebar-h,0px)] z-[90] items-start pt-[12vh]"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">Quick switcher</DialogTitle>
        {/* The ranking is ours, so cmdk only moves the selection. */}
        <Command label="Jump to a channel, person or page" shouldFilter={false} loop value={active} onValueChange={setActive}>
          <CommandInput
            autoFocus
            placeholder="Where to?"
            value={query}
            onValueChange={(next) => {
              setQuery(next);
              setActive("");
            }}
          />
          <CommandList label="Results">
            <CommandEmpty>Nothing by that name.</CommandEmpty>
            {results.map((entry) => (
              <CommandItem key={entry.id} value={entry.id} onSelect={() => choose(entry)}>
                <span aria-hidden="true" className="text-text-muted">
                  {entry.icon}
                </span>
                <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                <span className="text-xs text-text-muted">{entry.kind}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

/** Ctrl/Cmd+K: go to any channel, conversation, person or page by typing its name. */
export function QuickSwitcher() {
  return useSwitcherOpen() ? <Switcher /> : null;
}
