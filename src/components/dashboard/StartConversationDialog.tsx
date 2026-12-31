import { useMemo, useState } from "react";
import { Globe, Search } from "lucide-react";
import { Command, CommandInput, CommandItem, CommandList, Dialog, DialogContent, DialogTitle } from "@pufferblow/spines";
import { peerHandle } from "../../features/dms/api";
import { useConversations, useOpenDirectMessage } from "../../features/dms/hooks";
import { useFriends } from "../../features/friends/hooks";
import { isOnline } from "../../features/members/presence";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import type { PresenceStatus, UserProfile } from "../../features/users/types";
import { isDeletedAccount } from "../../lib/deletedAccount";
import { elsewhere, personName } from "../../lib/personName";
import { classifyAuthError } from "../../utils/authErrors";
import { PersonName } from "../people/PersonName";
import { NoMatch } from "../ui/NoMatch";
import { Avatar } from "./Avatar";

/** The address of someone on another server: `name@host`. */
const REMOTE_HANDLE = /^@?[^@\s]+@[^@\s]+\.[^@\s]+$|^@?[^@\s]+@localhost(:\d+)?$/i;

type Section = "Recent" | "Friends" | "On this server" | "From other servers";
const SECTIONS: Section[] = ["Recent", "Friends", "On this server", "From other servers"];
/** How many of each to show before anything is typed, and in all. */
const AT_FIRST = 6;
const AT_MOST = 30;

interface Row {
  userId: string;
  section: Section;
  name: string;
  host: string | null;
  peer: string;
  avatarUrl: string | null;
  status: PresenceStatus;
  profile: UserProfile | undefined;
}

/** Opens a conversation with anyone: people you talk to, friends, everyone on this server, or an address elsewhere. */
export function StartConversationDialog({ onClose }: { onClose: () => void }) {
  const { data: conversations } = useConversations();
  const { data: friends } = useFriends();
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();
  const openDm = useOpenDirectMessage();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("");
  const home = me?.origin_server;

  const everyone = useMemo<Row[]>(() => {
    const profiles = new Map((users ?? []).map((u) => [u.user_id, u] as const));
    const rows = new Map<string, Row>();
    const add = (section: Section, p: { userId: string; username: string; host: string; avatarUrl: string | null; status: PresenceStatus }) => {
      if (p.userId === me?.user_id || rows.has(p.userId) || isDeletedAccount(p.username)) return;
      rows.set(p.userId, { ...p, section, name: personName(p, home), host: elsewhere(p.host, home), peer: peerHandle(p, home), profile: profiles.get(p.userId) });
    };
    (conversations ?? []).forEach((c) => add("Recent", { userId: c.peerUserId, username: c.peerUsername, host: c.peerHost, avatarUrl: c.peerAvatarUrl, status: c.peerStatus }));
    (friends ?? []).forEach((f) => add("Friends", f));
    [...(users ?? [])]
      .filter((u) => u.membership_status !== "kicked")
      .sort((a, b) => Number(isOnline(b.status)) - Number(isOnline(a.status)) || a.username.localeCompare(b.username))
      .forEach((u) => add(elsewhere(u.origin_server, home) ? "From other servers" : "On this server", { userId: u.user_id, username: u.username, host: u.origin_server, avatarUrl: u.avatar_url, status: u.status }));
    return [...rows.values()];
  }, [conversations, friends, users, me?.user_id, home]);

  const q = query.trim().replace(/^@/, "").toLowerCase();
  const results = useMemo(() => {
    if (!q) return SECTIONS.flatMap((section) => everyone.filter((r) => r.section === section).slice(0, AT_FIRST));
    const matches = everyone.filter((r) => `${r.name}${r.host ?? ""}`.toLowerCase().includes(q));
    const later = (r: Row) => Number(!r.name.toLowerCase().startsWith(q));
    return matches.sort((a, b) => later(a) - later(b)).slice(0, AT_MOST);
  }, [everyone, q]);

  const address = REMOTE_HANDLE.test(query.trim()) && !everyone.some((r) => `${r.name}${r.host ?? ""}`.toLowerCase() === q) ? query.trim().replace(/^@/, "") : null;
  const start = (peer: string) => openDm.mutate(peer, { onSuccess: onClose });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} overlayClassName="items-start pt-[12vh]" className="flex h-[min(520px,76vh)] max-w-[460px] flex-col overflow-hidden p-0">
        <DialogTitle className="sr-only">Find or start a conversation</DialogTitle>
        {/* The ranking is ours, so cmdk only moves the selection. */}
        <Command label="People" shouldFilter={false} loop value={active} onValueChange={setActive} className="min-h-0 flex-1">
          <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border-secondary px-4">
            <Search size={17} aria-hidden="true" className="shrink-0 text-text-muted" />
            <CommandInput
              autoFocus
              value={query}
              onValueChange={(next) => {
                setQuery(next);
                setActive("");
                openDm.reset();
              }}
              placeholder="A name, or name@server"
              className="h-full flex-1 border-0 p-0 text-base"
            />
          </div>
          <CommandList label="People" className="max-h-none min-h-0 flex-1 px-2 py-2">
            {address && (
              <CommandItem value={`address:${address}`} disabled={openDm.isPending} onSelect={() => start(address)} className="h-12 gap-3 px-2.5 text-text data-[selected=true]:bg-text/[0.07]">
                <span className="grid size-8 place-items-center rounded-full bg-text/10 text-text-tertiary">
                  <Globe size={16} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  Message <b className="font-semibold">{address}</b> on their server
                </span>
              </CommandItem>
            )}
            {results.length === 0 && !address && (q ? <NoMatch what="one here" query={query.trim()} /> : <p className="m-0 px-2.5 py-3 text-sm text-text-tertiary">Nobody else is here yet. To reach someone on another server, type their address: name@server.</p>)}
            {SECTIONS.map((section) => {
              const rows = results.filter((r) => r.section === section);
              if (rows.length === 0) return null;
              return (
                <div key={section} role="group" aria-label={section} className="pb-2">
                  <h3 aria-hidden="true" className="pb-section-label m-0 px-2.5 pb-1 pt-1.5">
                    {section}
                  </h3>
                  {rows.map((r) => (
                    <CommandItem key={r.userId} value={r.userId} disabled={openDm.isPending} onSelect={() => start(r.peer)} className="h-12 gap-3 px-2.5 text-text data-[selected=true]:bg-text/[0.07]">
                      <Avatar name={r.name} src={r.avatarUrl} seed={r.userId} size={32} presence={r.status} ringColor="var(--color-surface-tertiary)" />
                      <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
                        <PersonName name={r.name} person={r.profile} dim={!isOnline(r.status)} className="text-sm font-semibold" />
                        {r.host && <span className="truncate text-xs text-text-muted">{r.host}</span>}
                      </span>
                    </CommandItem>
                  ))}
                </div>
              );
            })}
          </CommandList>
        </Command>
        {openDm.error && (
          <p role="alert" className="pb-error m-0 border-t border-border-secondary px-4 py-3">
            {classifyAuthError(openDm.error, "Couldn't open that conversation.").message}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
