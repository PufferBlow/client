import {
  Activity,
  Bot,
  Ban,
  Eye,
  Flag,
  Globe,
  HardDrive,
  Hash,
  Key,
  LayoutDashboard,
  Network,
  Palette,
  AtSign,
  Smile,
  ShieldBan,
  Ticket,
  UserCheck,
  Settings2,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface ControlPanelSection {
  id: string;
  label: string;
  icon: LucideIcon;
  /** One line shown under the page title. */
  description: string;
  /** Sections without a built screen show a "coming soon" panel. */
  planned?: string[];
  /** The screen draws its own title, because it has pages of its own under it. */
  ownTitle?: boolean;
}

export const SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, description: "What needs you, whether people use the server, and what changed." },
  { id: "health", label: "Health", icon: Activity, description: "Whether everything works, how fast it is, and what went wrong before." },
  { id: "storage", label: "Storage", icon: HardDrive, description: "What people have uploaded, how much room it takes, and what can go." },
  {
    id: "settings",
    label: "Settings",
    icon: Settings2,
    description: "Name, privacy, upload limits and file types.",
  },
  { id: "appearance", label: "Appearance", icon: Palette, description: "The banner, icon and colours of your server." },
  { id: "members", label: "Members", icon: Users, description: "Everyone with an account on this server." },
  { id: "join-requests", label: "Join requests", icon: UserCheck, description: "People asking to join, for you to approve or decline." },
  { id: "invites", label: "Invitations", icon: Ticket, description: "Codes that let people join." },
  { id: "channels", label: "Channels", icon: Hash, description: "Every text, voice and mixed channel on this server." },
  { id: "emoji", label: "Emoji & stickers", icon: Smile, description: "Custom emoji and stickers people can use on this server." },
  { id: "bots", label: "Bots", icon: Bot, description: "Make a bot, get its token, and choose its permissions and commands." },
  {
    id: "roles",
    label: "Roles",
    icon: Key,
    description: "Give people a title, a badge, or a hand in running the server.",
    ownTitle: true,
  },
  { id: "peers", label: "Peers", icon: Globe, description: "The instances this one federates with, and the rules for each." },
  { id: "community", label: "Community address", icon: AtSign, description: "A way in for people who use other software." },
  {
    id: "relays",
    label: "Relays",
    icon: Network,
    description: "Servers that pass messages between instances.",
    planned: ["Add and remove relays", "See what each relay carries"],
  },
  {
    id: "blocklist",
    label: "Blocklist",
    icon: Ban,
    description: "Instances that are not welcome here.",
  },
  {
    id: "blocked-ips",
    label: "Blocked IPs",
    icon: ShieldBan,
    description: "Addresses that are turned away before they reach the server.",
  },
  {
    id: "reports",
    label: "Reports",
    icon: Flag,
    description: "What members have reported, and what was done about it.",
  },
  {
    id: "audit",
    label: "Audit log",
    icon: Eye,
    description: "Who changed what, and when. Sign-ins are left out unless you pick them.",
  },
] as const satisfies readonly ControlPanelSection[];

export type SectionId = (typeof SECTIONS)[number]["id"];

/** How the navigation groups the sections, in order. */
export const GROUPS: ReadonlyArray<{ name: string; ids: readonly SectionId[] }> = [
  { name: "Instance", ids: ["overview", "health", "storage", "settings", "appearance"] },
  { name: "Community", ids: ["members", "join-requests", "invites", "channels", "roles", "emoji", "bots"] },
  { name: "Federation", ids: ["peers", "community", "relays", "blocklist"] },
  { name: "Safety", ids: ["reports", "blocked-ips", "audit"] },
];

export const DEFAULT_SECTION: SectionId = "overview";

export const isSectionId = (value: string | undefined): value is SectionId => SECTIONS.some((s) => s.id === value);
