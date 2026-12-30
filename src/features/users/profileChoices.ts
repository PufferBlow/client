import {
  BANNER_CHOICES,
  CARD_EFFECTS,
  CARD_THEMES,
  FRAMES,
  NAME_EFFECTS,
  NAME_FONTS,
  NAMEPLATES,
  PROFILE_TONES,
  type ProfileSettings,
  type ProfileTone,
  randomSettings,
  TONES,
} from "@pufferblow/spines";
import type { UserProfile } from "./types";

/** What instances from before the richer profiles accept. They refuse an update with anything else in it. */
const FIRST = {
  frames: ["none", "ring", "spines", "bubbles"],
  themes: ["mono", "tinted", "duo"],
  banners: ["ripple", "burst", "halftone", "crowd", "duo"],
  fonts: ["marcellus", "barlow", "condensed"],
};

export interface ProfileChoices {
  /** Whether the instance knows card effects, name effects, nameplates, links and the rest that came with them. */
  rich: boolean;
  frames: typeof FRAMES;
  themes: typeof CARD_THEMES;
  banners: typeof BANNER_CHOICES;
  fonts: typeof NAME_FONTS;
  tones: readonly ProfileTone[];
}

/** What the person's instance lets them choose. A profile always carries every setting its instance knows. */
export function choicesFor(profile: Pick<UserProfile, "profile_settings">): ProfileChoices {
  const rich = profile.profile_settings != null && "card_effect" in profile.profile_settings;
  const known = <T extends { id: string }>(all: readonly T[], first: readonly string[]) => (rich ? all : all.filter((c) => first.includes(c.id)));
  return {
    rich,
    frames: known(FRAMES, FIRST.frames),
    themes: known(CARD_THEMES, FIRST.themes),
    banners: known(BANNER_CHOICES, FIRST.banners),
    fonts: known(NAME_FONTS, FIRST.fonts),
    tones: rich ? PROFILE_TONES : TONES,
  };
}

/** A random look made only of what the instance accepts. */
export function surprise(current: ProfileSettings, choices: ProfileChoices, random: () => number = Math.random): ProfileSettings {
  const next = randomSettings(current, random);
  if (choices.rich) return next;
  const one = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  return {
    ...next,
    frame: one(choices.frames).id,
    card_theme: one(choices.themes).id,
    banner_pattern: one(choices.banners).id,
    name_font: one(choices.fonts).id,
    tone: one(choices.tones),
    tone2: one(choices.tones),
    card_effect: CARD_EFFECTS[0]!.id,
    name_effect: NAME_EFFECTS[0]!.id,
    nameplate: NAMEPLATES[0]!.id,
  };
}
