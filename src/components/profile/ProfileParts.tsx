import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { AvatarFrame, Button, defaultAvatarUrl, type Look, type ProfileLink, RoleTag } from "@pufferblow/spines";
import { PRESENCE } from "../../features/members/presence";
import { rolesOf } from "../../features/users/roles";
import { parseMarkdown } from "../../lib/markdown";
import { resolveAssetUrl } from "../../services/authed";
import { Markdown } from "../ui/Markdown";
import type { CardProfile } from "./profileData";

/** The avatar with the frame its owner chose, cut out of the card, with the presence dot. A button when it leads somewhere. */
export function ProfileAvatar({ profile, look, size, src, onClick }: { profile: CardProfile; look: Look; size: number; src?: string; onClick?: () => void }) {
  const presence = PRESENCE[profile.status] ?? PRESENCE.offline;
  const image = src ?? resolveAssetUrl(profile.avatar_url) ?? defaultAvatarUrl(look.handle);
  const dot = Math.round(size * 0.2);
  const inside = (
    <>
      <AvatarFrame frame={look.settings.frame} colour={look.hex} colour2={look.hex2} outline={look.cardTop} />
      <span className="relative block size-full rounded-full" style={{ background: look.cardTop, boxShadow: look.ring }}>
        <img src={image} alt="" draggable={false} className="block size-full rounded-full object-cover" />
      </span>
      {presence.dot !== "none" && (
        <span
          role="img"
          aria-label={presence.label}
          className="absolute bottom-0 right-0 rounded-full"
          style={{
            width: dot,
            height: dot,
            background: presence.dot === "hollow" ? look.cardTop : presence.color,
            boxShadow: `${presence.dot === "hollow" ? `inset 0 0 0 3px ${presence.color}, ` : ""}0 0 0 4px ${look.cardTop}`,
          }}
        />
      )}
    </>
  );
  const box = `relative block shrink-0 rounded-full ${look.puffsOnHover ? "pb-puffs" : ""}`;
  return onClick ? (
    <Button variant="plain" type="button" aria-label={`Open ${profile.username}'s full profile`} onClick={onClick} className={`${box} cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-focus`} style={{ width: size, height: size }}>
      {inside}
    </Button>
  ) : (
    <div className={box} style={{ width: size, height: size }}>
      {inside}
    </div>
  );
}

/** Name, pronouns and handle, with the name in the font and paint its owner chose. */
export function ProfileName({ profile, look, size }: { profile: CardProfile; look: Look; size: number }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h2
        className="m-0 max-w-full self-start text-text [overflow-wrap:anywhere]"
        style={{ font: look.nameStyle.font.replace(/\d+px/, `${size}px`), letterSpacing: look.nameStyle.letterSpacing, textTransform: look.nameStyle.textTransform, ...look.namePaint }}
      >
        {profile.username}
      </h2>
      <p className="m-0 text-sm text-text-tertiary [overflow-wrap:anywhere]">
        <span>
          {profile.username}@{profile.origin_server}
        </span>
        {profile.pronouns && (
          <>
            <span aria-hidden="true"> · </span>
            <span>{profile.pronouns}</span>
          </>
        )}
      </p>
    </div>
  );
}

/** What someone is up to, as a bubble. */
export function StatusBubble({ text }: { text: string }) {
  return <p className="m-0 max-w-full self-start rounded-lg rounded-tl-xs bg-black/40 px-3 py-2 text-sm leading-snug text-text-body [overflow-wrap:anywhere]">{text}</p>;
}

export function ProfileSectionBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1.5">
      <h3 className="pb-section-label m-0">{title}</h3>
      {children}
    </section>
  );
}

/** The about text, with the same formatting as a message. */
export function AboutText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-1.5 text-sm leading-normal text-text-body [overflow-wrap:anywhere]">
      <Markdown blocks={parseMarkdown(text)} />
    </div>
  );
}

export function RoleTags({ profile, max }: { profile: CardProfile; max?: number }) {
  const roles = rolesOf(profile);
  if (roles.length === 0) return null;
  const shown = max ? roles.slice(0, max) : roles;
  const rest = roles.slice(shown.length);
  return (
    <ul aria-label="Roles" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {shown.map((role) => (
        <li key={role.id}>
          <RoleTag name={role.name} colour={role.colour} badge={role.badge} />
        </li>
      ))}
      {rest.length > 0 && (
        <li className="inline-flex h-6 items-center rounded-[7px] bg-text/10 px-2 text-xs font-semibold text-text-body" title={rest.map((r) => r.name).join(", ")}>
          +{rest.length}
        </li>
      )}
    </ul>
  );
}

const hostOf = (url: string) => new URL(url).host.replace(/^www\./, "");

/** Links the person put on their profile. The host is always shown, so a label cannot pass for another site. */
export function ProfileLinks({ links }: { links: readonly ProfileLink[] }) {
  return (
    <ul aria-label="Links" className="m-0 flex list-none flex-col gap-1 p-0">
      {links.map((link, i) => (
        <li key={i} className="min-w-0">
          <a href={link.url} target="_blank" rel="noreferrer noopener nofollow" title={link.url} className="group/link flex min-w-0 items-center gap-2 text-sm text-text no-underline">
            <ExternalLink size={14} aria-hidden="true" className="shrink-0 text-text-tertiary" />
            <span className="truncate group-hover/link:underline">{link.label || hostOf(link.url)}</span>
            {link.label && <span className="ml-auto max-w-[50%] shrink-0 truncate text-xs text-text-tertiary">{hostOf(link.url)}</span>}
          </a>
        </li>
      ))}
    </ul>
  );
}
