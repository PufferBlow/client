import type { CSSProperties } from "react";
import type { Look } from "@pufferblow/spines";
import type { UserProfile } from "../../features/users/types";
import { resolveAssetUrl } from "../../services/authed";

export type CardProfile = Pick<
  UserProfile,
  | "user_id"
  | "username"
  | "origin_server"
  | "about"
  | "status"
  | "pronouns"
  | "custom_status"
  | "avatar_url"
  | "banner_url"
  | "avatar_kind"
  | "banner_kind"
  | "accent_color"
  | "profile_settings"
  | "roles_ids"
  | "resolved_roles"
  | "created_at"
>;

export function bannerBackground(profile: CardProfile, look: Look): CSSProperties {
  const url = profile.banner_kind === "image" ? resolveAssetUrl(profile.banner_url) : undefined;
  if (url) return { backgroundImage: `url("${url.replace(/["\\\s]/g, encodeURIComponent)}")`, backgroundSize: "cover", backgroundPosition: `center ${look.settings.banner_focus}` };
  if (profile.banner_kind === "solid") return { background: profile.accent_color ?? look.hex };
  return { background: look.banner };
}

/** "December 2026", or null when the instance did not say. */
export function memberSince(profile: CardProfile): string | null {
  const date = profile.created_at ? new Date(profile.created_at) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString([], { month: "long", year: "numeric" }) : null;
}
