import type { AuditChange, AuditLogEntry } from "./auditLog";
import { formatBytes } from "../../lib/files";
import { blockReasonLabel } from "../federation/peers";
import { durationLabel } from "./moderation";
import { permissionName } from "./permissions";

/** The kinds of action the log can be narrowed to, as the server groups them. */
export const AUDIT_GROUPS = [
  { id: "people", label: "People" },
  { id: "access", label: "Joining" },
  { id: "roles", label: "Roles" },
  { id: "channels", label: "Channels" },
  { id: "messages", label: "Messages" },
  { id: "server", label: "Server" },
  { id: "emoji", label: "Emoji & stickers" },
  { id: "federation", label: "Federation" },
  { id: "signins", label: "Sign-ins" },
] as const;

export type AuditGroup = (typeof AUDIT_GROUPS)[number]["id"];
export const isAuditGroup = (value: string | null): value is AuditGroup =>
  AUDIT_GROUPS.some((g) => g.id === value);

interface Words {
  group: AuditGroup;
  /** What follows the name of whoever did it. `{target}` and `{channel}` stand for what the entry names. */
  says: string | ((entry: AuditLogEntry) => string);
  /** Something was taken away or someone was shut out. */
  harsh?: boolean;
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;
const count = (value: unknown) => (typeof value === "number" ? value : 0);

const PEER_STATUS: Record<string, string> = {
  federating: "accepted {target}",
  limited: "limited {target}",
  blocked: "blocked {target}",
  pending: "put {target} on hold",
};
const PEER_IMPORT: Record<string, string> = {
  blocked: "blocked",
  federating: "accepted",
  limited: "limited",
};
const REPORT_ANSWER: Record<string, string> = {
  dismissed: "dismissed a report",
  warned: "answered a report with a warning",
  timed_out: "answered a report with a timeout",
  banned: "answered a report with a ban",
};
const emoji = (verb: string) => (e: AuditLogEntry) =>
  `${verb} the ${e.details.kind === "emoji" ? "emoji" : "sticker"} {target}`;

const WORDS: Record<string, Words> = {
  user_banned: { group: "people", says: "banned {target}", harsh: true },
  user_unbanned: { group: "people", says: "lifted the ban on {target}" },
  user_timed_out: {
    group: "people",
    says: ({ details }) =>
      typeof details.duration_minutes === "number"
        ? `timed out {target} for ${durationLabel(details.duration_minutes)}`
        : "timed out {target}",
    harsh: true,
  },
  user_timeout_cleared: { group: "people", says: "ended the timeout of {target}" },
  member_removed: { group: "people", says: "removed {target} from the server", harsh: true },
  member_reinstated: { group: "people", says: "let {target} back in" },
  user_joined: {
    group: "people",
    says: ({ details }) =>
      typeof details.home === "string" ? `joined from ${details.home}` : "joined the server",
  },
  account_deleted: { group: "people", says: "deleted their account", harsh: true },
  account_recovered: { group: "people", says: "set a new password with a code" },
  password_reset_code_issued: { group: "people", says: "made a password reset code for {target}" },
  user_report_submitted: { group: "people", says: "reported {target}" },
  message_report_submitted: {
    group: "people",
    says: ({ details }) =>
      Array.isArray(details.message_ids) && details.message_ids.length > 1
        ? `reported ${details.message_ids.length} messages`
        : "reported a message",
  },
  report_resolved: {
    group: "people",
    says: ({ details }) => REPORT_ANSWER[String(details.action)] ?? "answered a report",
  },

  invite_created: { group: "access", says: "made an invitation code" },
  invite_revoked: { group: "access", says: "cancelled an invitation code", harsh: true },
  join_request_decided: {
    group: "access",
    says: ({ details, target }) => {
      const who = target ? "{target}" : String(details.handle ?? "someone");
      return details.decision === "approved"
        ? `let ${who} in`
        : `turned down ${who}'s request to join`;
    },
  },
  ip_blocked: { group: "access", says: "blocked the address {target}", harsh: true },
  ip_unblocked: { group: "access", says: "unblocked the address {target}" },

  role_created: { group: "roles", says: "created the role {target}" },
  role_updated: { group: "roles", says: "changed the role {target}" },
  role_deleted: { group: "roles", says: "deleted the role {target}", harsh: true },
  user_roles_updated: { group: "roles", says: "changed the roles of {target}" },

  channel_created: { group: "channels", says: "created {target}" },
  channel_updated: { group: "channels", says: "changed {target}" },
  channel_deleted: { group: "channels", says: "deleted {target}", harsh: true },
  channel_member_added: { group: "channels", says: "added {target} to {channel}" },
  channel_member_removed: {
    group: "channels",
    says: "took {target} out of {channel}",
    harsh: true,
  },
  category_created: { group: "channels", says: "created the category {target}" },
  category_updated: { group: "channels", says: "renamed the category {target}" },
  category_deleted: { group: "channels", says: "deleted the category {target}", harsh: true },
  categories_reordered: { group: "channels", says: "moved the categories around" },

  message_deleted: {
    group: "messages",
    says: "deleted a message by {target} in {channel}",
    harsh: true,
  },
  message_pinned: { group: "messages", says: "pinned a message by {target} in {channel}" },
  message_unpinned: { group: "messages", says: "unpinned a message by {target} in {channel}" },

  server_settings_updated: {
    group: "server",
    says: ({ details }) =>
      details.field === "appearance"
        ? "changed how the server looks"
        : "changed the server settings",
  },
  server_avatar_updated: { group: "server", says: "changed the server icon" },
  server_banner_updated: { group: "server", says: "changed the server banner" },
  runtime_config_updated: { group: "server", says: "changed the runtime settings" },
  backup_config_updated: { group: "server", says: "changed the backup settings" },
  background_task_run: {
    group: "server",
    says: ({ details }) => `ran the task ${fieldLabel(String(details.task))}`,
  },
  background_task_toggled: {
    group: "server",
    says: ({ details }) =>
      `turned ${details.enabled ? "on" : "off"} the task ${fieldLabel(String(details.task))}`,
  },
  file_deleted: {
    group: "server",
    says: ({ details }) =>
      count(details.count) > 1
        ? `deleted ${plural(count(details.count), "uploaded file")}`
        : "deleted an uploaded file",
    harsh: true,
  },
  storage_limit_changed: { group: "server", says: "changed how much the server may store" },
  storage_cleaned: {
    group: "server",
    says: ({ details }) => `cleared out ${plural(count(details.count), "unused file")}`,
  },
  bot_created: { group: "server", says: "created the bot {target}" },
  bot_updated: { group: "server", says: "changed the bot {target}" },
  bot_token_replaced: { group: "server", says: "gave the bot {target} a new token" },
  bot_revoked: { group: "server", says: "shut down the bot {target}", harsh: true },

  sticker_created: { group: "emoji", says: emoji("added") },
  sticker_updated: { group: "emoji", says: emoji("changed") },
  sticker_deleted: { group: "emoji", says: emoji("deleted"), harsh: true },

  community_changed: {
    group: "federation",
    says: ({ changes }) => {
      const enabled = changes.find((c) => c.field === "enabled");
      if (enabled) return `turned the community address ${enabled.after ? "on" : "off"}`;
      return changes.length > 0 ? "renamed the community address" : "saved the community address";
    },
  },
  federation_mode_changed: { group: "federation", says: "changed who this server federates with" },
  blocklist_sharing_changed: { group: "federation", says: "changed who can see the block list" },
  blocks_adopted: {
    group: "federation",
    says: ({ details }) => `blocked ${plural(count(details.count), "instance")} from ${String(details.source)}'s list`,
    harsh: true,
  },
  peer_added: { group: "federation", says: "added {target}" },
  peer_status_changed: {
    group: "federation",
    says: ({ details }) => PEER_STATUS[String(details.status)] ?? "changed {target}",
  },
  peer_policy_changed: { group: "federation", says: "changed the rules for {target}" },
  peer_removed: { group: "federation", says: "removed {target}", harsh: true },
  peers_imported: {
    group: "federation",
    says: ({ details }) =>
      `imported ${plural(count(details.count), "instance")} as ${PEER_IMPORT[String(details.status)] ?? String(details.status)}`,
  },

  user_signed_in: { group: "signins", says: "signed in" },
  logs_viewed: { group: "signins", says: "read the server logs" },

  // The names everything about joining and federation was written under before the ones above.
  join_access_changed: { group: "access", says: "" },
  federation_changed: { group: "federation", says: "" },
};

export const groupOf = (action: string): AuditGroup => WORDS[action]?.group ?? "server";
export const isHarsh = (action: string): boolean => WORDS[action]?.harsh === true;

/**
 * What the entry says after the name of whoever did it, with `{target}` and `{channel}` still in it. Null when there
 * are no words for the action, or the entry lacks what they name: then its own title is all there is.
 */
export function sentenceOf(entry: AuditLogEntry): string | null {
  const says = WORDS[entry.action]?.says;
  const text = typeof says === "function" ? says(entry) : says;
  if (!text || (text.includes("{target}") && !entry.target)) return null;
  return entry.channel ? text : text.replace(/ (in|to|out of) \{channel\}/, "");
}

const FIELDS: Record<string, string> = {
  channel_name: "Name",
  role_name: "Name",
  scopes: "May",
  disabled_commands: "Commands switched off",
  display_name: "Name",
  server_name: "Name",
  alias: "Shortcode",
  is_active: "Shown in the picker",
  is_private: "Private",
  slow_mode_seconds: "Slow mode",
  outside_stickers: "Stickers from other servers",
  user_limit: "People at once",
  badge_tone: "Badge colour",
  badge_glyph: "Badge icon",
  privileges: "Permissions",
  join_mode: "Who can join",
  max_message_length: "Longest message",
  storage_limit_gb: "Storage limit",
  max_image_size: "Largest image",
  max_video_size: "Largest video",
  max_audio_size: "Largest audio file",
  max_document_size: "Largest document",
  max_total_attachment_size: "All files of one message",
  max_sticker_size: "Largest sticker",
  max_gif_size: "Largest GIF",
  allowed_images_extensions: "Image types",
  allowed_videos_extensions: "Video types",
  allowed_doc_extensions: "File types",
  allowed_stickers_extensions: "Sticker types",
  allowed_gif_extensions: "GIF types",
  avatar_kind: "Icon",
  banner_kind: "Banner",
  avatar_seed: "Drawn icon",
  tone: "Colour",
  tone2: "Second colour",
  name_font: "Name style",
  discover: "Show in Discover",
};

/** `max_rate` and `BACKUP_MODE` as words: "Max rate", "Backup mode". */
export function fieldLabel(field: string): string {
  const words = (FIELDS[field] ?? field).replace(/_/g, " ");
  const plain = words === words.toUpperCase() ? words.toLowerCase() : words;
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

const VALUES: Record<string, Record<string, string>> = {
  join_mode: { open: "Anyone", invite: "People with a code", request: "People who ask" },
};
/** What an empty value means, where that is more than "nothing there". */
const EMPTY: Record<string, string> = { audio_quality: "Server default", category: "No category" };
/** Choices from a short list, stored as a bare word. Unset, they are what the server's own look gives. */
const CHOICES =
  /^(tone2?|theme|name_font|icon_(style|face)|banner_(pattern|fill|height|focus|line|kind)|avatar_kind|badge_(tone|glyph)|audio_quality)$/;
const OFF_AT_ZERO: Record<string, string> = { slow_mode_seconds: "Off", user_limit: "No limit" };

/** A value as someone would say it: "On", "10 MB", "Nothing". */
export function valueLabel(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "")
    return EMPTY[field] ?? (CHOICES.test(field) ? "Default" : "Nothing");
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (typeof value === "number") {
    if (value === 0 && OFF_AT_ZERO[field]) return OFF_AT_ZERO[field];
    if (field === "slow_mode_seconds")
      return value % 60 === 0 ? durationLabel(value / 60) : plural(value, "second");
    if (field === "max_message_length") return plural(value, "character");
    if (field.endsWith("_gb")) return `${value.toLocaleString()} GB`;
    if (/^max_.*_size$/.test(field)) return `${value.toLocaleString()} MB`;
    return value.toLocaleString();
  }
  if (Array.isArray(value)) return value.length > 0 ? value.map(String).join(", ") : "Nothing";
  if (typeof value === "object") return JSON.stringify(value);
  const text = String(value);
  return VALUES[field]?.[text] ?? (CHOICES.test(field) ? fieldLabel(text) : text);
}

/** One item that was added to or removed from a list. */
export const itemLabel = (field: string, item: string): string =>
  field === "privileges" || field === "scopes" ? permissionName(item) : field === "disabled_commands" ? `/${item}` : item;

/** Changes worth a line: one that only repeats what the sentence says is left out. */
export const changesShown = ({ action, changes }: AuditLogEntry): AuditChange[] => {
  if (action === "peer_status_changed") return [];
  return action === "community_changed" ? changes.filter((c) => c.field !== "enabled") : changes;
};

/** Why an instance was blocked, as written with the block. */
function blockReasons({ action, details, changes }: AuditLogEntry): string[] {
  const change = changes.find((c) => c.field === "block_reasons");
  const given = action === "peer_status_changed" ? details.status === "blocked" && (change?.after ?? change?.added) : details.reasons;
  return Array.isArray(given) ? given.map((reason) => blockReasonLabel(String(reason))) : [];
}

/** What else the entry says, in words: why, for how long, where. */
export function notesOf(entry: AuditLogEntry): string[] {
  const { action, details: d } = entry;
  const notes: string[] = [];
  if (action === "invite_created" || action === "invite_revoked") {
    if (d.note) notes.push(String(d.note));
    if (d.code_tail) notes.push(`Ends in ${String(d.code_tail)}`);
    if (action === "invite_created") {
      notes.push(typeof d.max_uses === "number" ? plural(d.max_uses, "use") : "Any number of uses");
      notes.push(
        typeof d.expires_in_hours === "number"
          ? `Lasts ${durationLabel(d.expires_in_hours * 60)}`
          : "Never runs out",
      );
    }
  }
  if (action === "role_deleted" && count(d.holders) > 0)
    notes.push(`${plural(count(d.holders), "person", "people")} had it`);
  if (action === "peer_added" && d.status && d.status !== "federating")
    notes.push(`As ${PEER_IMPORT[String(d.status)] ?? String(d.status)}`);
  if (/^peers?_/.test(action)) notes.push(...blockReasons(entry));
  if (action === "file_deleted" && d.file) notes.push(String(d.file));
  if (count(d.freed_bytes) > 0) notes.push(`${formatBytes(count(d.freed_bytes))} freed`);
  if (action.endsWith("_report_submitted") && d.category) notes.push(String(d.category));
  return notes;
}

/** What someone typed as the reason, or what they wrote in their report. */
export function reasonOf({ action, details }: AuditLogEntry): string | null {
  const text = action.endsWith("_report_submitted") ? details.description : details.reason;
  return typeof text === "string" && text.trim() !== "" ? text : null;
}
