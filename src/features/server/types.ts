import type { ServerLookChoice } from "../../lib/serverLook";

export type JoinMode = "open" | "invite" | "request";

/** Public `GET /system/server-info` payload (fields the client uses). */
export interface ServerInfo {
  server_id: string;
  server_name: string;
  server_description: string | null;
  version: string;
  avatar_url: string | null;
  banner_url: string | null;
  /** `image` is an upload; anything else is the default art the look replaces. */
  avatar_kind?: string | null;
  banner_kind?: string | null;
  accent_color?: string | null;
  members_count: number | null;
  online_members: number | null;
  is_private: boolean;
  /** Who may join: anyone, with an invitation code, or by asking and being approved. Older servers do not say (anyone). */
  join_mode?: JoinMode;
  /** Signing up needs an email address, and a forgotten password can be reset by email. */
  sends_email?: boolean;
  max_message_length: number | null;
  /** For all attachments of one message together, in MB. */
  max_total_attachment_size: number | null;
  welcome_message?: string | null;
  /** How the owner chose the server to look; each part is null until chosen. An older server lists only the first four. */
  look?: ServerLookChoice;
  creation_date?: string | null;
  allowed_image_types?: string[] | null;
  allowed_video_types?: string[] | null;
  allowed_file_types?: string[] | null;
  allowed_sticker_types?: string[] | null;
  allowed_gif_types?: string[] | null;
  /** Upload limits, in MB. */
  max_image_size?: number | null;
  max_video_size?: number | null;
  max_audio_size?: number | null;
  /** Documents and everything else. */
  max_file_size?: number | null;
  max_sticker_size?: number | null;
  max_gif_size?: number | null;
  /** Stores pictures that are already converted to AVIF as they are. Older servers do not say, and convert them again. */
  takes_finished_avif?: boolean;
  /** Carries direct messages that only the two people's devices can read. */
  encrypted_direct_messages?: boolean;
}
