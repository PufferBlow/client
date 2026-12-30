import { identity, lookOf, type Tone, TONE_HEX } from "@pufferblow/spines";
import type { UserProfile } from "./types";

/**
 * The colour a person's name is written in: the one they chose, else the one their default avatar
 * already shows, so a pink fish never sits beside a green name. A grey avatar or an uploaded
 * picture has no colour to follow, so the handle gives one.
 */
export function nameColour(user: Pick<UserProfile, "user_id" | "username" | "origin_server" | "profile_settings" | "avatar_url">): string {
  const look = lookOf(user);
  if (look.settings.tone) return look.hex;
  // With no avatar at all, `Avatar` draws the fish for the user id.
  if (!user.avatar_url) return identity(user.user_id).hex;
  const tone = /\/assets\/avatars\/pb-avatar-[a-z]+-([a-z]+)\./.exec(user.avatar_url)?.[1];
  return tone && Object.hasOwn(TONE_HEX, tone) ? TONE_HEX[tone as Tone] : look.hex;
}
