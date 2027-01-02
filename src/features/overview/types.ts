import type { ChannelType } from "../channels/types";

/** `GET /api/v1/system/overview`: how the last days went, and what waits for somebody. */
export type Period = 7 | 30 | 90;
export const PERIODS: readonly Period[] = [7, 30, 90];

/** People who wrote in a channel or joined a call, what was written, and who became a member. Direct messages and bots are never counted. */
export interface Figures {
  people: number;
  messages: number;
  joined: number;
}
export type Figure = keyof Figures;

export interface OverviewDay extends Figures {
  /** `YYYY-MM-DD`, in the time zone that was asked for. */
  day: string;
}

export interface ChannelUse {
  channel_id: string;
  channel_name: string;
  channel_type: ChannelType;
  is_private: boolean;
  people: number;
  messages: number;
}

export interface NewMember {
  user_id: string;
  username: string;
  avatar_url: string | null;
  joined_at: string;
  /** Has written something or joined a call, ever. */
  took_part: boolean;
}

export interface Waiting {
  count: number;
  oldest_at: string | null;
}

export interface Overview {
  days: Period;
  members: number;
  totals: Figures;
  /** The same length of time just before; null when the server is younger than that. */
  before: Figures | null;
  series: OverviewDay[];
  busiest: ChannelUse[];
  /** Channels nobody used in the whole period. Names only the first few. */
  quiet: { count: number; channels: ChannelUse[] };
  newest: NewMember[];
  /** Null for what this person can't deal with. */
  waiting: { join_requests: Waiting | null; reports: Waiting | null };
}
