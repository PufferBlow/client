import { useMemo, useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router";
import { Pin, Search, Users } from "lucide-react";
import { Button, fishUrl, SkeletonRow } from "@pufferblow/spines";
import type { Conversation } from "../../features/dms/api";
import { useConversations } from "../../features/dms/hooks";
import { arrange, isClosed, useShelf } from "../../features/dms/shelf";
import { useDmUnread } from "../../features/dms/unread";
import { useFriendRequests } from "../../features/friends/hooks";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { drawerClasses, useSidebarDrawer } from "../../features/navigation/sidebarDrawerContext";
import { usePersonMenu } from "../people/usePersonMenu";
import { CountBadge } from "./Avatar";
import { ConversationRow } from "./ConversationRow";
import { StartConversationDialog } from "./StartConversationDialog";

function Section({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={label} className="mb-2">
      <h2 className="pb-section-label m-0 flex items-center gap-1.5 px-2 pb-1.5 pt-3">
        {label}
        {icon}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{children}</ul>
    </section>
  );
}

/** The left column of the home screen: a way to reach anyone, Friends, then your conversations. */
export function HomeSidebar({ activeConversationId }: { activeConversationId?: string }) {
  const drawer = useSidebarDrawer();
  const navigate = useNavigate();
  const { data: conversations = [], isPending } = useConversations();
  const { data: requests } = useFriendRequests();
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();
  const { countFor } = useDmUnread(conversations);
  const { shelf, close } = useShelf();
  const [starting, setStarting] = useState(false);

  const people = useMemo(() => new Map((users ?? []).map((u) => [u.user_id, u] as const)), [users]);
  const { pinned, others } = arrange(conversations, shelf);
  // The one you are reading is always listed, even in the moment before opening it has put it back.
  const open = conversations.find((c) => c.id === activeConversationId);
  const listed = open && isClosed(shelf, open) ? [open, ...others] : others;

  const afterClosing = (conversation: Conversation) => {
    if (conversation.id === activeConversationId) navigate("/dashboard/friends");
  };
  const menu = usePersonMenu({ onClosed: afterClosing });

  const row = (c: Conversation) => {
    const active = c.id === activeConversationId;
    const unread = active ? 0 : countFor(c);
    return (
      <ConversationRow
        key={c.id}
        conversation={c}
        person={people.get(c.peerUserId)}
        home={me?.origin_server}
        active={active}
        unread={unread}
        onMenu={(point) => menu.open({ person: { userId: c.peerUserId, username: c.peerUsername, host: c.peerHost }, conversation: c, unread, ...point })}
        onClose={() => {
          close(c);
          afterClosing(c);
        }}
      />
    );
  };

  return (
    <aside className={`flex w-[288px] shrink-0 flex-col overflow-hidden mb-[calc(var(--dock-h,56px)+8px)] rounded-lg bg-background-secondary ${drawerClasses(drawer.open)}`} aria-label="Home">
      <div className="flex flex-col gap-2 border-b border-border-secondary p-2.5">
        <Button
          variant="plain"
          type="button"
          onClick={() => setStarting(true)}
          className="flex h-9 w-full items-center gap-2.5 rounded-md bg-background px-3 text-left text-sm font-normal text-text-tertiary transition-colors duration-(--motion-fast) hover:bg-surface-secondary hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
        >
          <Search size={15} aria-hidden="true" />
          Find or start a conversation
        </Button>
        <NavLink
          to="/dashboard/friends"
          end
          className={({ isActive }) =>
            `flex h-10 items-center gap-2.5 rounded-md px-3 text-sm font-semibold no-underline transition-colors duration-(--motion-fast) focus-visible:outline-2 focus-visible:outline-focus ${
              isActive ? "bg-surface-tertiary text-text" : "text-text-tertiary hover:bg-surface-secondary hover:text-text"
            }`
          }
        >
          <Users size={17} aria-hidden="true" />
          Friends
          <CountBadge count={requests?.incoming.length ?? 0} className="ml-auto" />
        </NavLink>
      </div>
      <nav aria-label="Direct messages" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {isPending ? (
          <div role="status" aria-busy="true" className="pt-3">
            <span className="sr-only">Loading conversations…</span>
            {[0, 1, 2, 3].map((i) => (
              <SkeletonRow key={i} index={i} avatar={36} />
            ))}
          </div>
        ) : pinned.length + listed.length === 0 ? (
          <div className="flex flex-col items-center px-5 pt-10 text-center">
            <img src={fishUrl("sleepy", "ash")} alt="" width={56} height={56} draggable={false} className="size-14 select-none" />
            <p className="m-0 mt-3 text-sm font-semibold text-text-secondary">It&apos;s quiet in here</p>
            <p className="m-0 mt-1 text-xs text-text-muted">Conversations you start, or that people start with you, are kept here.</p>
          </div>
        ) : (
          <>
            {pinned.length > 0 && (
              <Section label="Pinned" icon={<Pin size={11} aria-hidden="true" />}>
                {pinned.map(row)}
              </Section>
            )}
            {listed.length > 0 && <Section label="Direct messages">{listed.map(row)}</Section>}
          </>
        )}
      </nav>
      {menu.node}
      {starting && <StartConversationDialog onClose={() => setStarting(false)} />}
    </aside>
  );
}
