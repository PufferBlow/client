import {
  BANNER_CHOICES,
  bannerChoiceCss,
  bannerCss,
  EXPRESSIONS,
  identity,
  spaceIconStyle,
  type BannerChoice,
  type CardTheme,
  type Expression,
  type NameFont,
  type SpaceIconStyle,
  type Tone,
  TONE_HEX,
  TONES,
} from "@pufferblow/spines";
import type { CSSProperties } from "react";
import type { ServerInfo } from "../features/server/types";

export type BannerFill = "solid" | "gradient";
export type BannerHeight = "compact" | "regular" | "tall";
export type BannerFocus = "top" | "center" | "bottom";
export type BannerLine = "address" | "members" | "none";

/** How the owner chose the server to look. Every part may be null: "the default", which for the icon, colours and pattern is the one derived from the server's id. */
export interface ServerLookChoice {
  icon_style?: SpaceIconStyle | null;
  icon_face?: Expression | null;
  tone?: Tone | null;
  tone2?: Tone | null;
  banner_pattern?: BannerChoice | null;
  banner_fill?: BannerFill | null;
  banner_height?: BannerHeight | null;
  banner_focus?: BannerFocus | null;
  banner_line?: BannerLine | null;
  name_font?: NameFont | null;
  theme?: CardTheme | null;
}

export const ICON_STYLE_CHOICES: ReadonlyArray<{ id: SpaceIconStyle; label: string }> = [
  { id: "initials", label: "Initials" },
  { id: "crop", label: "Peeking fish" },
  { id: "bubble", label: "Bubble" },
  { id: "school", label: "School" },
];

export const BANNER_HEIGHTS: ReadonlyArray<{ value: BannerHeight; label: string }> = [
  { value: "compact", label: "Compact" },
  { value: "regular", label: "Regular" },
  { value: "tall", label: "Tall" },
];
export const BANNER_LINES: ReadonlyArray<{ value: BannerLine; label: string }> = [
  { value: "address", label: "Address" },
  { value: "members", label: "Who's online" },
  { value: "none", label: "Nothing" },
];
export const BANNER_FOCUSES: ReadonlyArray<{ value: BannerFocus; label: string }> = [
  { value: "top", label: "Top" },
  { value: "center", label: "Middle" },
  { value: "bottom", label: "Bottom" },
];
export const THEMES: ReadonlyArray<{ value: CardTheme; label: string }> = [
  { value: "mono", label: "Dark" },
  { value: "tinted", label: "Tinted" },
  { value: "duo", label: "Two colours" },
];

/** The patterns to choose from. A gradient is a fill that goes under any of them, so it is not one of them. */
export const SERVER_BANNER_CHOICES = BANNER_CHOICES.filter((choice) => choice.id !== "duo");
/** What a server from before the scenes and fills understands. */
export const BASIC_BANNER_CHOICES = BANNER_CHOICES.filter((choice) => ["ripple", "burst", "halftone", "crowd", "duo"].includes(choice.id));

/** Whether the server knows the whole look (it lists every setting it has), or only the first four. */
export const knowsWholeLook = (look: object | null | undefined): boolean => !!look && "theme" in look;

export const NAME_STYLES: Record<NameFont, CSSProperties> = {
  marcellus: { fontFamily: "var(--pb-font-display)", fontWeight: 400 },
  barlow: { fontFamily: "var(--pb-font-body)", fontWeight: 700 },
  condensed: { fontFamily: "var(--pb-font-label)", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase" },
  mono: { fontFamily: "var(--pb-font-mono)", fontWeight: 600 },
};

export interface ServerLook {
  /** For `SpaceIcon`'s `look`. */
  icon: { iconStyle: SpaceIconStyle; tone: Tone; face: Expression | null };
  tone: Tone;
  tone2: Tone;
  hex: string;
  hex2: string;
  bannerPattern: BannerChoice;
  bannerFill: BannerFill;
  bannerHeight: BannerHeight;
  bannerFocus: BannerFocus;
  bannerLine: BannerLine;
  nameFont: NameFont;
  theme: CardTheme;
  /** The banner background for the choice; `at` is where the pattern is centred. */
  banner: (at?: string) => string;
  /** The channel list in the server's colours: its background, and the surfaces a hovered and a selected row sit on. */
  sidebar: CSSProperties;
  /** The colour at the top of the channel list, which the banner fades into. */
  ground: string;
}

/**
 * The colour is mixed into the dark panel at a fixed, low strength, so the text on it stays readable whatever was
 * picked. The rows on it are lifted by the same colour, or the selected one would disappear into the tint.
 */
function sidebarColours(theme: CardTheme, hex: string, hex2: string): Pick<ServerLook, "sidebar" | "ground"> {
  if (theme === "mono") return { sidebar: {}, ground: "#121212" };
  const mix = (colour: string, percent: number) => `color-mix(in srgb, ${colour} ${percent}%, #121212)`;
  const ground = mix(hex, theme === "duo" ? 14 : 11);
  return {
    ground,
    sidebar: {
      background: theme === "duo" ? `linear-gradient(180deg, ${ground} 0%, ${mix(hex2, 14)} 100%)` : ground,
      ["--color-surface-secondary" as string]: `color-mix(in srgb, ${hex} 18%, #161616)`,
      ["--color-surface-tertiary" as string]: `color-mix(in srgb, ${hex} 26%, #1a1a1a)`,
    },
  };
}

/** What the server looks like: the owner's choices, and for any they did not make, what its id gives. */
export function serverLookOf(id: string, choice?: ServerLookChoice | null): ServerLook {
  const derived = identity(id);
  const tone = choice?.tone ?? derived.tone;
  const tone2 = choice?.tone2 ?? (tone === "sky" ? "violet" : "sky");
  const hex = TONE_HEX[tone] ?? derived.hex;
  const hex2 = TONE_HEX[tone2] ?? TONE_HEX.sky;
  const bannerPattern = choice?.banner_pattern ?? derived.pattern;
  const bannerFill = bannerPattern === "duo" ? "gradient" : (choice?.banner_fill ?? "solid");
  const theme = choice?.theme ?? "mono";
  return {
    icon: { iconStyle: choice?.icon_style ?? spaceIconStyle(id), tone, face: choice?.icon_face ?? null },
    tone,
    tone2,
    hex,
    hex2,
    bannerPattern,
    bannerFill,
    bannerHeight: choice?.banner_height ?? "regular",
    bannerFocus: choice?.banner_focus ?? "center",
    bannerLine: choice?.banner_line ?? "address",
    nameFont: choice?.name_font ?? "marcellus",
    theme,
    banner: (at = "14% 130%") =>
      bannerPattern === "duo" ? bannerChoiceCss("duo", hex, hex2) : bannerCss(hex, bannerPattern, at, bannerFill === "gradient" ? hex2 : undefined),
    ...sidebarColours(theme, hex, hex2),
  };
}

/** The settings of `next` that differ from `saved` (missing and null are the same: nothing chosen). */
export function lookChanges(saved: ServerLookChoice, next: ServerLookChoice): Record<string, string | null> {
  const changes: Record<string, string | null> = {};
  for (const key of new Set([...Object.keys(saved), ...Object.keys(next)]) as Set<keyof ServerLookChoice>) {
    if ((saved[key] ?? null) !== (next[key] ?? null)) changes[key] = next[key] ?? null;
  }
  return changes;
}

/** Colours, icon and banner picked at random, for "Surprise me". The layout (height, line, name style) is left as it is. */
export function randomLook(current: ServerLookChoice, random: () => number = Math.random): ServerLookChoice {
  const choose = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const tone = choose(TONES);
  return {
    ...current,
    tone,
    tone2: choose(TONES.filter((other) => other !== tone)),
    icon_style: choose(ICON_STYLE_CHOICES).id,
    icon_face: random() < 0.5 ? choose(EXPRESSIONS) : null,
    banner_pattern: choose(SERVER_BANNER_CHOICES).id,
    banner_fill: choose(["solid", "gradient"] as const),
    theme: choose(THEMES).value,
  };
}

/** The uploaded picture, cropped to the part the owner chose, or the pattern. */
export const bannerBackground = (look: ServerLook, picture: string | null | undefined, at?: string): string =>
  picture ? `url("${picture}") center ${look.bannerFocus} / cover` : look.banner(at);

/** "3 online · 12 members", leaving out what the server does not say. */
export function memberLine(info: Pick<ServerInfo, "members_count" | "online_members"> | undefined): string {
  const online = info?.online_members;
  const members = info?.members_count;
  return [online != null ? `${online.toLocaleString()} online` : null, members != null ? `${members.toLocaleString()} ${members === 1 ? "member" : "members"}` : null].filter(Boolean).join(" · ");
}
