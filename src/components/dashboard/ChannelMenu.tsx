import type { ChannelDialog } from "../channels/ChannelDialogs";
import { ContextMenu } from "../ui/ContextMenu";
import { useMarkChannelRead, useUnreadCounts } from "../../features/channels/hooks";
import { canCreateChannels, canDeleteChannels, canEditChannels, canManageChannelPeople } from "../../features/channels/permissions";
import { hasVoice, type Channel } from "../../features/channels/types";
import { useMuteChannel, useMutedChannels } from "../../features/notifications/hooks";
import { useMyProfile } from "../../features/users/hooks";
import { useChannelCall } from "../../features/voice/useChannelCall";
import { useVoice } from "../../features/voice/voiceContext";
import { channelMenuEntries } from "./channelMenuEntries";
import { failure, useCopy, type MenuPoint, type Notify } from "./useSidebarMenus";

/**
 * The menu itself, mounted only while open. It is gone by the time the server answers, and the callbacks given to
 * `mutate` go with it, so a refusal is reported from the promise instead.
 */
export function ChannelMenu({ channel, point, notify, onDialog, onClose }: { channel: Channel; point: MenuPoint; notify: Notify; onDialog: (dialog: ChannelDialog) => void; onClose: () => void }) {
  const id = channel.channel_id;
  const copy = useCopy(notify);
  const { data: unread } = useUnreadCounts();
  const { data: me } = useMyProfile();
  const isMuted = useMutedChannels().has(id);
  const markRead = useMarkChannelRead();
  const mute = useMuteChannel();
  const voice = useVoice();
  const call = useChannelCall(channel, hasVoice(channel));

  return (
    <ContextMenu
      x={point.x}
      y={point.y}
      label={`Actions for ${channel.channel_name}`}
      onClose={onClose}
      entries={channelMenuEntries(channel, {
        unread: unread?.[id] ?? 0,
        muted: isMuted,
        call: {
          state: call.connected || call.connecting ? "in" : "out",
          full: call.full,
          micOff: voice.isMuted,
          deafened: voice.isDeafened,
        },
        canCreate: canCreateChannels(me),
        canEdit: canEditChannels(me),
        canDelete: canDeleteChannels(me),
        canManagePeople: canManageChannelPeople(me),
        canCopyLink: /^https?:$/.test(window.location.protocol),
        actions: {
          joinCall: () => call.join(),
          leaveCall: () => void voice.leave(),
          toggleMic: voice.toggleMute,
          toggleDeafen: voice.toggleDeafen,
          markRead: () => void markRead.mutateAsync(id).catch((e) => notify(failure(e, "Couldn't mark the channel as read."), "error")),
          toggleMute: () => void mute.mutateAsync({ channelId: id, muted: !isMuted }).catch((e) => notify(failure(e, "Couldn't change the mute setting."), "error")),
          copyLink: () => void copy(`${window.location.origin}/dashboard/channels/${encodeURIComponent(id)}`, "Channel link copied."),
          copyId: () => void copy(id, "Channel ID copied."),
          addPeople: () => onDialog({ kind: "edit", channel, focusPeople: true }),
          create: () => onDialog({ kind: "create" }),
          duplicate: () => onDialog({ kind: "create", template: { ...channel, channel_name: `${channel.channel_name}-copy` } }),
          settings: () => onDialog({ kind: "edit", channel }),
          remove: () => onDialog({ kind: "delete", channel }),
        },
      })}
    />
  );
}
