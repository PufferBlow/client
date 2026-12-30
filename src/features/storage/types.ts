/** What a stored file is, in the order the space bar shows them. */
export const FILE_KINDS = ["image", "video", "audio", "file", "profile", "emoji"] as const;
export type StoredKind = (typeof FILE_KINDS)[number];

/** `new`: nothing uses it yet, but it only just arrived. `loose`: uploaded by itself, and nothing here points to it. */
export type StoredState = "used" | "unused" | "loose" | "new";
export type StoredSort = "newest" | "oldest" | "largest" | "name";

export interface Tally {
  files: number;
  bytes: number;
}

export interface Uploader {
  user_id: string;
  username: string;
  avatar_url: string | null;
}

/** `GET /api/v1/storage/overview`. */
export interface StorageOverview {
  provider: "local" | "s3";
  /** The folder, or the name of the bucket. */
  location: string;
  used_bytes: number;
  /** Null in a bucket: it has no limit of its own. */
  limit_bytes: number | null;
  disk_free_bytes: number | null;
  disk_total_bytes: number | null;
  encrypted: boolean;
  files: number;
  /** Previews and the like, which are not files anyone uploaded. */
  other_bytes: number;
  kinds: (Tally & { kind: StoredKind })[];
  unused: Tally;
  loose: Tally;
  people: (Uploader & Tally)[];
  grace_hours: number;
}

export type FixedPlace = "profile_picture" | "profile_banner" | "server_icon" | "server_banner" | "role_badge" | "emoji";

export interface Place {
  place: FixedPlace | "channel" | "private_channel" | "direct_message";
  count: number;
  /** Only for `channel`. */
  channel_id?: string;
  channel_name?: string;
  message_id?: string;
}

export interface StoredFile {
  id: string;
  /** Null, like `url`, for a file from a conversation the viewer cannot open. */
  name: string | null;
  url: string | null;
  preview_url: string | null;
  type: string;
  kind: StoredKind;
  size: number;
  uploaded_at: string;
  uploader: Uploader | null;
  state: StoredState;
  places: Place[];
  /** In use as a picture, a badge or an emoji: it has to be changed there first. */
  locked: boolean;
}

export interface FileQuery {
  q: string;
  kind: StoredKind | "";
  state: StoredState | "";
  uploader: string;
  sort: StoredSort;
  page: number;
}

export interface FilePage {
  files: StoredFile[];
  total: number;
  total_bytes: number;
  page: number;
  pages: number;
  per_page: number;
}
