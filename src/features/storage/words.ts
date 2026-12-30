import { TONE_HEX } from "@pufferblow/spines";
import type { Place, StoredFile, StoredKind, StoredState } from "./types";

export const KIND: Readonly<Record<StoredKind, { label: string; colour: string }>> = {
  image: { label: "Images", colour: TONE_HEX.sky },
  video: { label: "Videos", colour: TONE_HEX.coral },
  audio: { label: "Audio", colour: TONE_HEX.violet },
  file: { label: "Documents and other files", colour: TONE_HEX.brass },
  profile: { label: "Profile and server pictures", colour: TONE_HEX.rose },
  emoji: { label: "Emoji, stickers and badges", colour: TONE_HEX.sage },
};

export const STATE: Readonly<Record<StoredState, string>> = {
  used: "In use",
  unused: "Not used",
  loose: "Not attached to anything",
  new: "Just uploaded",
};

const FIXED: Readonly<Record<Exclude<Place["place"], "channel" | "private_channel" | "direct_message">, string>> = {
  profile_picture: "Profile picture",
  profile_banner: "Profile banner",
  server_icon: "Server icon",
  server_banner: "Server banner",
  role_badge: "Role badge",
  emoji: "Emoji or sticker",
};

/** "#general", "Direct message", "Profile picture". */
export function placeName(place: Place): string {
  if (place.place === "channel") return `#${place.channel_name}`;
  if (place.place === "private_channel") return "Private channel";
  if (place.place === "direct_message") return "Direct message";
  return FIXED[place.place] ?? "Somewhere else";
}

/** One line on where a file is used: "#general and 2 more places", or why it is not. */
export function usedIn(file: StoredFile): string {
  const [first, ...rest] = file.places;
  if (!first) return STATE[file.state];
  if (rest.length > 0) return `${placeName(first)} and ${rest.length} more ${rest.length === 1 ? "place" : "places"}`;
  const messages = first.place === "channel" || first.place === "private_channel" || first.place === "direct_message";
  return messages && first.count > 1 ? `${placeName(first)}, ${first.count} messages` : placeName(first);
}

/** The name, or what stands in for one that belongs to a conversation the viewer is not in. */
export function fileTitle(file: StoredFile): string {
  if (file.name !== null) return file.name;
  if (file.places.some((p) => p.place === "direct_message")) return "File from a direct message";
  if (file.places.some((p) => p.place === "private_channel")) return "File from a private channel";
  return "Private file";
}

export const countFiles = (n: number) => `${n.toLocaleString()} ${n === 1 ? "file" : "files"}`;
export const countMessages = (n: number) => `${n.toLocaleString()} ${n === 1 ? "message" : "messages"}`;

/** Nearly full from here on, the same as the server's own health check. */
export const NEARLY_FULL = 0.9;
