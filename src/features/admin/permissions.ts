/** What each privilege lets someone do, in words. The server decides which exist; this only describes and groups them. */
export interface Permission {
  id: string;
  name: string;
  note: string;
  /** How it reads in "Can …". */
  short: string;
}

export interface PermissionGroup {
  name: string;
  note: string;
  items: readonly Permission[];
}

const p = (id: string, name: string, note: string, short: string): Permission => ({ id, name, note, short });

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  {
    name: "Talking",
    note: "In channels they can already see.",
    items: [
      p("send_messages", "Send messages", "Write in channels.", "send messages"),
      p("upload_files", "Attach files", "Add pictures and files to a message.", "attach files"),
      p("use_outside_stickers", "Use stickers from other servers", "Send stickers of other servers they are on, in channels that take them.", "use outside stickers"),
      p("moderate_content", "Pin messages and use @everyone", "Pin or unpin in a channel, and notify the whole channel at once.", "pin messages"),
      p("delete_messages", "Delete other people's messages", "Everyone can always delete their own.", "delete messages"),
    ],
  },
  {
    name: "Channels",
    note: "Making channels and deciding who sees them.",
    items: [
      p("create_channels", "Create channels", "Add text, voice and mixed channels.", "create channels"),
      p("edit_channels", "Edit channels", "Rename a channel and change its settings.", "edit channels"),
      p("delete_channels", "Delete channels", "Remove a channel and everything in it.", "delete channels"),
      p("view_private_channels", "See every private channel", "Even the ones they were not added to.", "see private channels"),
      p("manage_channel_users", "Choose who is in private channels", "Add people to a private channel, or take them out.", "manage private channels"),
    ],
  },
  {
    name: "Looking after people",
    note: "Who gets in, and what happens when someone misbehaves.",
    items: [
      p("manage_join_requests", "Answer join requests", "Approve or decline people who ask to join.", "answer join requests"),
      p("manage_invites", "Make invitation codes", "Create codes that let people in, and cancel them.", "make invitations"),
      p("mute_users", "Time people out", "Stop someone writing or speaking for a while.", "time people out"),
      p("kick_users", "Remove people", "Take someone out until they are let back in.", "remove people"),
      p("ban_users", "Ban people", "Block someone until the ban is lifted.", "ban people"),
      p("view_audit_logs", "See reports and the audit log", "Read what members reported and who changed what.", "see reports"),
      p("manage_blocked_ips", "Block IP addresses", "Turn an address away before it reaches the server.", "block addresses"),
    ],
  },
  {
    name: "Running the server",
    note: "Give these to people you trust with the whole server.",
    items: [
      p("manage_server_privileges", "Manage roles", "Create and edit roles, and give them to people. They can only hand out what they can do themselves.", "manage roles"),
      p("manage_server_settings", "Change server settings", "Name, privacy, upload limits and the server look.", "change settings"),
      p("manage_stickers", "Manage emoji and stickers", "Add and remove the custom ones.", "manage emoji"),
      p("view_server_stats", "See server health", "The overview and health screens.", "see server health"),
      p("view_files", "Browse all uploaded files", "The storage screen: every stored file and who uploaded it. Files from direct messages show without a name.", "browse files"),
      p("delete_files", "Delete uploaded files", "Remove any stored file.", "delete files"),
      p("manage_storage", "Clean up storage", "Clear out files nothing uses any more.", "clean up storage"),
      p("manage_background_tasks", "Run background tasks", "See scheduled jobs and start one by hand.", "run tasks"),
    ],
  },
];

/** Older instances still list these, though nothing on them ever checked one. */
const DEAD = new Set(["create_users", "delete_users", "edit_users", "view_users", "reset_user_tokens", "edit_messages", "view_messages"]);

const KNOWN = new Map(PERMISSION_GROUPS.flatMap((g) => g.items.map((item) => [item.id, item] as const)));

/** A privilege's name, or its id in words when this client does not know it. */
export function permissionName(id: string): string {
  const words = id.replace(/_/g, " ");
  return KNOWN.get(id)?.name ?? words.charAt(0).toUpperCase() + words.slice(1);
}

/** The groups an instance has something for, with any privilege this client has no words for at the end. */
export function permissionGroups(catalog: readonly { privilege_id: string; privilege_name: string }[]): PermissionGroup[] {
  const offered = new Set(catalog.map((c) => c.privilege_id));
  const groups: PermissionGroup[] = PERMISSION_GROUPS.map((g) => ({ ...g, items: g.items.filter((item) => offered.has(item.id)) }));
  const others = catalog.filter((c) => !KNOWN.has(c.privilege_id) && !DEAD.has(c.privilege_id)).map((c) => p(c.privilege_id, c.privilege_name, "", c.privilege_name.toLowerCase()));
  return [...groups, { name: "Other", note: "This server also has these.", items: others }].filter((g) => g.items.length > 0);
}

/** One line on what a role lets people do: "Can pin messages, create channels and 2 more." */
export function permissionSummary(privileges: readonly string[]): string {
  const words = [...KNOWN.values()].filter((item) => privileges.includes(item.id)).map((item) => item.short);
  if (words.length === 0) return "A title and a badge. Nothing extra allowed.";
  if (words.length === 1) return `Can ${words[0]}.`;
  if (words.length <= 3) return `Can ${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}.`;
  return `Can ${words.slice(0, 2).join(", ")} and ${words.length - 2} more.`;
}
