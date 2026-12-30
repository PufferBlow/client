import { Skeleton, Button } from "@pufferblow/spines";
import type { KeyboardEvent, MouseEvent } from "react";
import { useServerAppearance } from "../../features/server/look";
import { NavLink, useMatch } from "react-router";
import { BellOff, ChevronDown, ChevronRight, MoreHorizontal } from "lucide-react";
import { groupChannels, useCategories } from "../../features/channels/categories";
import { useCollapsedCategories } from "../../features/channels/collapsed";
import { useHideMuted } from "../../features/channels/hideMuted";
import { useChannels, useUnreadCounts } from "../../features/channels/hooks";
import { hasText, hasVoice, type Channel } from "../../features/channels/types";
import { useChannelPings, useMutedChannels } from "../../features/notifications/hooks";
import { useServerInfo } from "../../features/server/hooks";
import { showToast } from "../../lib/toast";
import { CountBadge } from "./Avatar";
import { useChannelMenu } from "./useChannelMenu";
import { useServerMenu, type MenuPoint } from "./useSidebarMenus";
import { ChannelIcon } from "../channels/ChannelIcon";
import { ServerBanner } from "../server/ServerBanner";
import { useChannelCall } from "../../features/voice/useChannelCall";
import { ChannelRoster, JoinOrConnected, VoiceChannelRow } from "./VoiceChannelRow";
import { drawerClasses, useSidebarDrawer } from "../../features/navigation/sidebarDrawerContext";

type OpenChannelMenu = (channelId: string, point: MenuPoint) => void;

const isMenuKey = (e: KeyboardEvent) => e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey);

/** A group's name; selecting it folds the group up or opens it again. */
function GroupLabel({ children, collapsed, onToggle }: { children: string; collapsed: boolean; onToggle: () => void }) {
  return (
    <Button variant="plain"
      type="button"
      aria-expanded={!collapsed}
      aria-label={`${children} category`}
      title={collapsed ? "Expand" : "Collapse"}
      onClick={onToggle}
      className="pb-section-label flex w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent px-2.5 pb-1.5 pt-3.5 text-left hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
    >
      {collapsed ? <ChevronRight size={11} aria-hidden="true" /> : <ChevronDown size={11} aria-hidden="true" />}
      {children}
    </Button>
  );
}

/** The "more" button that stands in for right-click on touch screens and for keyboard users. */
function MoreButton({ label, onOpen }: { label: string; onOpen: (point: MenuPoint) => void }) {
  return (
    <Button variant="plain"
      type="button"
      aria-label={label}
      aria-haspopup="menu"
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        onOpen({ x: rect.left, y: rect.bottom + 4 });
      }}
      className="absolute right-1 top-1/2 hidden h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-text-tertiary hover:bg-active hover:text-text focus-visible:grid group-focus-within:grid group-hover:grid pointer-coarse:grid"
    >
      <MoreHorizontal size={15} aria-hidden="true" />
    </Button>
  );
}

/**
 * `unread` messages only highlight the channel; the red count is for `pings`: replies to you and
 * @-mentions.
 */
function TextChannelLink({ channel, unread, pings, muted, onMenu }: { channel: Channel; unread: number; pings: number; muted: boolean; onMenu: OpenChannelMenu }) {
  const id = channel.channel_id;
  const withCall = hasVoice(channel);
  const call = useChannelCall(channel, withCall);
  const showUnread = (unread > 0 || pings > 0) && !muted;
  return (
    <div
      className="group relative"
      onContextMenu={(e: MouseEvent) => {
        e.preventDefault();
        onMenu(id, { x: e.clientX, y: e.clientY });
      }}
    >
      {/* Its own box, so the buttons centre on this line however long the roster below grows. */}
      <div className="relative">
      <NavLink
        to={`/dashboard/channels/${encodeURIComponent(id)}`}
        onKeyDown={(e) => {
          if (!isMenuKey(e)) return;
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          onMenu(id, { x: rect.left + 24, y: rect.bottom });
        }}
        className={({ isActive }) =>
          [
            `flex h-8 items-center gap-2 rounded-sm pl-2.5 ${withCall ? "pr-16" : "pr-8"} text-sm transition-colors duration-(--motion-fast) hover:bg-surface-secondary`,
            isActive
              ? "bg-surface-tertiary font-semibold text-text"
              : showUnread
                ? "font-semibold text-text"
                : muted
                  ? "text-text-faint"
                  : "font-medium text-text-tertiary hover:text-text-body",
          ].join(" ")
        }
      >
        {showUnread && <span aria-hidden="true" className="absolute -left-2 top-1/2 h-2 w-1 -translate-y-1/2 rounded-r bg-text" />}
        <ChannelIcon type={channel.channel_type} isPrivate={channel.is_private} />
        <span className="flex-1 truncate">{channel.channel_name}</span>
        {muted && <BellOff size={12} aria-label="Muted" className="shrink-0" />}
        {!muted && <CountBadge count={pings} />}
      </NavLink>
      {withCall && <JoinOrConnected channel={channel} call={call} />}
      <MoreButton label={`Channel actions for ${channel.channel_name}`} onOpen={(point) => onMenu(id, point)} />
      </div>
      {withCall && <ChannelRoster participants={call.participants} />}
    </div>
  );
}

/** The banner is the button: pressing anywhere on it (or right-clicking) opens the server's menu under it. */
function SidebarHeader({ onMenu }: { onMenu: (point: MenuPoint) => void }) {
  const { data: server } = useServerInfo();
  const { banner, look } = useServerAppearance();

  return (
    <ServerBanner look={look} picture={banner} name={server?.server_name ?? " "} address={server?.server_id} info={server}>
      <Button variant="plain"
        type="button"
        aria-label="Server menu"
        aria-haspopup="menu"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          onMenu({ x: rect.left + 8, y: rect.bottom + 4 });
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu({ x: e.clientX, y: e.clientY });
        }}
        className="group/banner absolute inset-0 block w-full cursor-pointer rounded-t-lg border-0 bg-transparent transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
      >
        <span aria-hidden="true" className="absolute bottom-3 right-3 grid size-7 place-items-center rounded-full bg-black/45 text-text group-hover/banner:bg-black/65">
          <ChevronDown size={16} />
        </span>
      </Button>
    </ServerBanner>
  );
}

export function ChannelSidebar() {
  const drawer = useSidebarDrawer();
  const { data: channels, isPending, error } = useChannels();
  const { data: unread = {} } = useUnreadCounts();
  const pings = useChannelPings();
  const muted = useMutedChannels();
  const channelMenu = useChannelMenu(showToast);
  const serverMenu = useServerMenu(showToast);

  const { data: categories = [] } = useCategories();
  const { collapsed, toggle } = useCollapsedCategories();
  const activeChannelId = useMatch("/dashboard/channels/:channelId")?.params.channelId;
  const hideMuted = useHideMuted();
  const { look } = useServerAppearance();
  /** Muted channels put away stay in view while you are in them, or when someone in them is asking for you. */
  const kept = (c: Channel) => !hideMuted || !muted.has(c.channel_id) || c.channel_id === activeChannelId || (pings[c.channel_id] ?? 0) > 0;
  /** In a folded group only the channel you are in and those with something unread stay in view. */
  const shown = (group: string, list: Channel[]) =>
    collapsed.has(group)
      ? list.filter((c) => kept(c) && (c.channel_id === activeChannelId || (unread[c.channel_id] ?? 0) > 0 || (pings[c.channel_id] ?? 0) > 0))
      : list.filter(kept);
  // Channels in a category are shown with it, text and voice together; the rest keep the two plain groups.
  const groups = groupChannels(channels ?? [], categories);
  const categorised = groups.filter((g) => g.category !== null);
  const loose = groups.find((g) => g.category === null)?.channels ?? [];
  const textChannels = loose.filter(hasText);
  const voiceChannels = loose.filter((c) => c.channel_type === "voice");
  const nothing = (channels ?? []).length === 0;

  const renderChannel = (channel: Channel) =>
    channel.channel_type === "voice" ? (
      <VoiceChannelRow
        key={channel.channel_id}
        channel={channel}
        onMenu={channelMenu.open}
        moreButton={<MoreButton label={`Channel actions for ${channel.channel_name}`} onOpen={(point) => channelMenu.open(channel.channel_id, point)} />}
      />
    ) : (
      <TextChannelLink
        key={channel.channel_id}
        channel={channel}
        unread={unread[channel.channel_id] ?? 0}
        pings={pings[channel.channel_id] ?? 0}
        muted={muted.has(channel.channel_id)}
        onMenu={channelMenu.open}
      />
    );

  return (
    <aside className={`flex w-[288px] shrink-0 flex-col overflow-hidden mb-[calc(var(--dock-h,56px)+8px)] rounded-lg bg-background-secondary ${drawerClasses(drawer.open)}`} style={look.sidebar}>
      <SidebarHeader onMenu={serverMenu.open} />

      <nav aria-label="Channels" className="min-h-0 flex-1 overflow-y-auto px-2 pt-1">
        {isPending ? (
          <div role="status" className="flex flex-col gap-2 px-2 pt-4" aria-busy="true">
            <span className="sr-only">Loading channels…</span>
            {["w-2/3", "w-1/2", "w-3/4", "w-3/5", "w-1/2"].map((width, i) => (
              <Skeleton key={i} className={`h-6 ${width}`} />
            ))}
          </div>
        ) : error && !channels ? (
          <p className="pb-error px-3 pt-4">Couldn&apos;t load channels.</p>
        ) : (
          <>
            {categorised.map(({ category, channels: inside }) => (
              <section key={category!.category_id} aria-label={category!.name}>
                <GroupLabel collapsed={collapsed.has(category!.category_id)} onToggle={() => toggle(category!.category_id)}>
                  {category!.name}
                </GroupLabel>
                <div className="flex flex-col gap-px">{shown(category!.category_id, inside).map(renderChannel)}</div>
              </section>
            ))}
            {textChannels.length > 0 && (
              <section>
                <GroupLabel collapsed={collapsed.has("loose-text")} onToggle={() => toggle("loose-text")}>
                  Channels
                </GroupLabel>
                <div className="flex flex-col gap-px">{shown("loose-text", textChannels).map(renderChannel)}</div>
              </section>
            )}
            {voiceChannels.length > 0 && (
              <section>
                <GroupLabel collapsed={collapsed.has("loose-voice")} onToggle={() => toggle("loose-voice")}>
                  Voice
                </GroupLabel>
                <div className="flex flex-col gap-px">
                  {shown("loose-voice", voiceChannels).map((channel) => (
                    <VoiceChannelRow
                      key={channel.channel_id}
                      channel={channel}
                      onMenu={channelMenu.open}
                      moreButton={<MoreButton label={`Channel actions for ${channel.channel_name}`} onOpen={(point) => channelMenu.open(channel.channel_id, point)} />}
                    />
                  ))}
                </div>
              </section>
            )}
            {nothing && (
              <p className="px-3 pt-4 text-sm text-text-muted">No channels yet.</p>
            )}
          </>
        )}
      </nav>


      {channelMenu.node}
      {serverMenu.node}
    </aside>
  );
}
