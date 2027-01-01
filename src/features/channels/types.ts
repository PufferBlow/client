export type ChannelType = "text" | "voice" | "mixed";

/** The longest topic the instance accepts. */
export const TOPIC_MAX = 256;
/** The most people a voice channel's limit can be set to. */
export const USER_LIMIT_MAX = 99;

export type AudioQuality = "low" | "balanced" | "high";

export interface Channel {
  channel_id: string;
  channel_name: string;
  channel_type: ChannelType;
  is_private: boolean;
  created_at: string;
  /** One line about what the channel is for. Instances that do not have topics yet send none. */
  topic?: string | null;
  /** The category it sits in (see `categories.ts`), and its order within that category. */
  category_id?: string | null;
  position?: number;
  /** Who a private channel was opened to, besides the roles that see every channel. */
  allowed_users?: string[] | null;
  /** Text and mixed: seconds a member waits between messages, 0 for no wait. Older instances send none of these three. */
  slow_mode_seconds?: number;
  /** Text and mixed: whether stickers from other servers can be sent. Instances that can't take any send nothing. */
  outside_stickers?: boolean;
  /** Voice and mixed: how many people fit in the call, 0 for no limit. */
  user_limit?: number;
  /** Voice and mixed: the call's sound quality; null for the instance's. */
  audio_quality?: AudioQuality | null;
}

/** `channel_id -> unread message count`. */
export type UnreadCounts = Record<string, number>;

export const hasText = (channel: Pick<Channel, "channel_type">): boolean => channel.channel_type !== "voice";
export const hasVoice = (channel: Pick<Channel, "channel_type">): boolean => channel.channel_type !== "text";

/** Whether the instance has slow mode, people limits and sound quality; one that does lists them on every channel. */
export const knowsRules = (channels: readonly Channel[] | undefined): boolean => channels?.some((c) => c.slow_mode_seconds !== undefined) ?? false;

export const TYPE_LABEL: Record<ChannelType, string> = { text: "Text", voice: "Voice", mixed: "Text + voice" };
