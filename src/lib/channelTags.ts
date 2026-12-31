import { createContext, useContext } from "react";
import type { Channel, ChannelType } from "../features/channels/types";

/**
 * Channel tags. In a message a tag is the channel's id, never its name: `<#id>` in a channel, `<#id@host>` in a direct
 * message, where `host` is the server the channel is on. Whoever reads it sees the name their own channel list has for
 * that id, so a tag tells nobody the name of a channel they can't see, and a renamed channel shows its new name.
 *
 * People type and edit tags as `#general`, or `#general@reef.example` in a direct message.
 */
export interface ChannelTag {
  id: string;
  host?: string;
}

const TAG = /<#([A-Za-z0-9-]{1,64})(?:@([A-Za-z0-9.:-]{1,255}))?>/;
const AT_START = new RegExp(`^${TAG.source}`);
const EVERY_TAG = new RegExp(TAG.source, "g");
const CODE = /(```[\s\S]*?```|`[^`\n]*`)/;

export const writeTag = ({ id, host }: ChannelTag): string => `<#${id}${host ? `@${host}` : ""}>`;

/** The tag at `at`, and how long it is, or null when there is none. */
export function channelTagAt(text: string, at: number): { tag: ChannelTag; length: number } | null {
  if (!text.startsWith("<#", at)) return null;
  const match = AT_START.exec(text.slice(at, at + 330));
  return match ? { tag: { id: match[1]!, ...(match[2] && { host: match[2].toLowerCase() }) }, length: match[0].length } : null;
}

/** `text` with each tag as plain words, and everything else as written. */
export const withTagWords = (text: string, read: ChannelTags["read"]): string =>
  text.replace(EVERY_TAG, (_tag, id: string, host?: string) => tagWords({ id, ...(host && { host: host.toLowerCase() }) }, read));

/** The servers named by the tags in `text`. */
export const taggedHosts = (text: string): string[] => [...new Set([...text.matchAll(EVERY_TAG)].flatMap((m) => (m[2] ? [m[2].toLowerCase()] : [])))];

// ---------------------------------------------------------------- what the reader knows about a tag

export interface TaggedChannel {
  id: string;
  name: string;
  type: ChannelType;
  isPrivate: boolean;
}

/** `hidden`: the reader is not in that server, or can't see that channel. `unknown`: not known yet, or it couldn't be asked. */
export type TagReading = { server?: string } & ({ status: "seen"; channel: TaggedChannel } | { status: "hidden" | "unknown" });

export interface ChannelTags {
  read: (tag: ChannelTag) => TagReading;
  /** Asks for the channels of these servers, if the reader is in them. */
  want: (hosts: readonly string[]) => void;
  /** Goes to the channel, on whichever server it is. */
  open: (tag: ChannelTag) => void;
}

export const ChannelTagsContext = createContext<ChannelTags>({ read: () => ({ status: "unknown" }), want: () => undefined, open: () => undefined });

export const useChannelTags = (): ChannelTags => useContext(ChannelTagsContext);

/** A tag as a few plain words, for previews. */
export function tagWords(tag: ChannelTag, read: ChannelTags["read"]): string {
  const reading = read(tag);
  return reading.status === "seen" ? `#${reading.channel.name}` : reading.status === "hidden" ? "#no-access" : "#channel";
}

// ---------------------------------------------------------------- writing a tag

/** A channel offered for `#`: `label` is what stands in the field (without the `#`), `tag` what is sent. */
export interface Taggable extends TaggedChannel {
  label: string;
  tag: string;
  /** The server it is on, where that has to be said. */
  server?: string;
}

/** A channel as it is offered. In a direct message `on` says which server it is on. */
export function taggable(channel: Pick<Channel, "channel_id" | "channel_name" | "channel_type" | "is_private">, on?: { host: string; name: string }): Taggable {
  const { channel_id: id, channel_name: name, channel_type: type, is_private: isPrivate } = channel;
  return { id, name, type, isPrivate, label: on ? `${name}@${on.host}` : name, tag: writeTag({ id, host: on?.host }), ...(on && { server: on.name }) };
}

type Written = Pick<Taggable, "label" | "tag">;

/** `#general` as it is sent. The longest name that fits wins; code is left alone, and so is a `#` inside a word. */
export function encodeTags(text: string, channels: readonly Written[]): string {
  if (!text.includes("#") || channels.length === 0) return text;
  const byLength = [...channels].sort((a, b) => b.label.length - a.label.length).map((c) => ({ ...c, label: c.label.toLowerCase() }));
  const outsideCode = (part: string): string => {
    let out = "";
    for (let i = 0; i < part.length; ) {
      const opens = part[i] === "#" && (i === 0 || /[\s([{*_~|]/.test(part.charAt(i - 1)));
      const rest = opens ? part.slice(i + 1).toLowerCase() : "";
      // `#general-chat` is not `#general`, and `#general@other.example` is on another server.
      const found = opens ? byLength.find(({ label }) => rest.startsWith(label) && !/^(?:[\p{L}\p{N}@-]|[_.:][\p{L}\p{N}])/u.test(rest.slice(label.length))) : undefined;
      out += found ? found.tag : part.charAt(i);
      i += found ? found.label.length + 1 : 1;
    }
    return out;
  };
  return text
    .split(CODE)
    .map((part, i) => (i % 2 === 1 ? part : outsideCode(part)))
    .join("");
}

/** Sent text as its writer reads it. `written` has what each tag became, so `encodeTags` can turn it back. */
export function decodeTags(text: string, read: ChannelTags["read"]): { text: string; written: Written[] } {
  const written: Written[] = [];
  const decoded = text.replace(EVERY_TAG, (tag, id: string, host?: string) => {
    const reading = read({ id, ...(host && { host: host.toLowerCase() }) });
    if (reading.status !== "seen") return tag;
    const label = reading.channel.name + (host ? `@${host}` : "");
    written.push({ label, tag });
    return `#${label}`;
  });
  return { text: decoded, written };
}

/** The `#word` the caret is in: where the `#` is and what has been typed after it. */
export function findTagQuery(text: string, caret: number): { start: number; query: string } | null {
  let i = caret;
  while (i > 0 && /[^\s#]/.test(text.charAt(i - 1))) i -= 1;
  if (i === 0 || text.charAt(i - 1) !== "#") return null;
  const start = i - 1;
  if (start > 0 && !/\s/.test(text.charAt(start - 1))) return null;
  const query = text.slice(i, caret);
  return query.length > 64 ? null : { start, query };
}

/** The channels for what has been typed: names that start with it first, then ones that contain it, each in the order given. */
export function matchTaggables(channels: readonly Taggable[], query: string, limit = 8): Taggable[] {
  const needle = query.toLowerCase();
  const starts = channels.filter((c) => c.label.toLowerCase().startsWith(needle));
  const contains = needle ? channels.filter((c) => !starts.includes(c) && `${c.label} ${c.server ?? ""}`.toLowerCase().includes(needle)) : [];
  return [...starts, ...contains].slice(0, limit);
}
