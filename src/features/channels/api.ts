import { authed } from "../../services/authed";
import type { AudioQuality, Channel, ChannelType, UnreadCounts } from "./types";

const CHANNELS = "/api/v1/channels";

export async function listChannels(): Promise<Channel[]> {
  // The trailing slash is required by the route.
  const { channels } = await authed.body<{ channels: Channel[] }>("POST", `${CHANNELS}/list/`);
  return channels ?? [];
}

export async function getUnreadCounts(): Promise<UnreadCounts> {
  const { unread_counts } = await authed.query<{ unread_counts?: UnreadCounts }>("GET", `${CHANNELS}/read-history`);
  return unread_counts ?? {};
}

export async function markChannelRead(channelId: string): Promise<void> {
  await authed.query("POST", `${CHANNELS}/${encodeURIComponent(channelId)}/mark_all_read`);
}

export interface NewChannel {
  channel_name: string;
  channel_type: ChannelType;
  is_private: boolean;
  /** Set after creation (the create route has no field for them), so a new channel can start with them. */
  topic?: string;
  category_id?: string | null;
  slow_mode_seconds?: number;
  outside_stickers?: boolean;
  user_limit?: number;
  /** "" for the instance's own. */
  audio_quality?: AudioQuality | "";
}

/**
 * The type can't change after creation, so an edit carries everything but that. The instance refuses a
 * rule the channel's type does not have. `topic: ""` clears the topic; `category_id: null` takes the channel out of its category.
 */
export type ChannelChanges = Partial<Omit<NewChannel, "channel_type">> & { position?: number };

export async function createChannel(channel: NewChannel): Promise<Channel> {
  const { channel_name, channel_type, is_private, topic, category_id, slow_mode_seconds, outside_stickers, user_limit, audio_quality } = channel;
  const { channel_data } = await authed.body<{ channel_data: Channel }>("POST", `${CHANNELS}/create/`, { channel_name, channel_type, is_private });
  // The rest is an update away, since the create route does not take it.
  const changes: ChannelChanges = {
    ...(topic?.trim() && { topic: topic.trim() }),
    ...(category_id && { category_id }),
    ...(slow_mode_seconds && { slow_mode_seconds }),
    ...(outside_stickers === false && { outside_stickers }),
    ...(user_limit && { user_limit }),
    ...(audio_quality && { audio_quality }),
  };
  return Object.keys(changes).length > 0 ? updateChannel(channel_data.channel_id, changes) : channel_data;
}

export async function updateChannel(channelId: string, changes: ChannelChanges): Promise<Channel> {
  const { channel_data } = await authed.body<{ channel_data: Channel }>(
    "PUT",
    `${CHANNELS}/${encodeURIComponent(channelId)}/update`,
    { ...changes },
  );
  return channel_data;
}

export async function deleteChannel(channelId: string): Promise<void> {
  await authed.query("DELETE", `${CHANNELS}/${encodeURIComponent(channelId)}/delete`);
}

/** Marks every channel you can see as read in one request. */
export async function markAllChannelsRead(): Promise<void> {
  await authed.query("POST", `${CHANNELS}/mark_all_read`);
}

/** Lets someone into a private channel. */
export async function addChannelPerson(channelId: string, userId: string): Promise<void> {
  await authed.query("PUT", `${CHANNELS}/${encodeURIComponent(channelId)}/add_user`, { query: { to_add_user_id: userId } });
}

export async function removeChannelPerson(channelId: string, userId: string): Promise<void> {
  await authed.query("DELETE", `${CHANNELS}/${encodeURIComponent(channelId)}/remove_user`, { query: { to_remove_user_id: userId } });
}
