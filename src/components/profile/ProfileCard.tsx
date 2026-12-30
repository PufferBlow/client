import { CardEffect, lookOf, type ProfileSettings } from "@pufferblow/spines";
import { ProfileActions, type ProfileActionHandlers } from "./ProfileActions";
import { bannerBackground, type CardProfile, memberSince } from "./profileData";
import { AboutText, ProfileAvatar, ProfileLinks, ProfileName, ProfileSectionBlock, RoleTags, StatusBubble } from "./ProfileParts";

export interface ProfileCardProps extends ProfileActionHandlers {
  profile: CardProfile;
  /** Settings to draw instead of the saved ones (the editor's live preview). */
  draft?: ProfileSettings;
  /** A picture to draw instead of the saved avatar (the editor's preview); already resolved. */
  avatarSrc?: string;
}

const AVATAR = 84;
const BANNER = 108;
/** Role tags on a card before the rest fold into a +N; the full profile shows them all. */
const MAX_TAGS = 5;

/**
 * The card that pops up from a name: banner, avatar in its frame, name, status, about, links and roles, in the
 * look its owner chose. They choose the colours, never the text's, so it stays readable whatever they pick.
 */
export function ProfileCard({ profile, draft, avatarSrc, onMessage, onEdit, onExpand }: ProfileCardProps) {
  const look = lookOf(profile, draft);
  const { sections, links, card_effect } = look.settings;
  const about = profile.about?.trim();
  const since = memberSince(profile);

  return (
    <article aria-label={`${profile.username}'s profile`} className="relative w-[300px] max-w-full rounded-xl shadow-modal" style={{ background: look.cardBackground }}>
      {/* Clipped by a square box inside the rounded one: Chromium drops the corners of a rounded scroller around a
          second rounded clip with something animated in it. */}
      <div className="relative overflow-hidden">
        <CardEffect effect={card_effect} colour={look.hex} colour2={look.hex2} still={!look.puffsOnHover} centre={{ x: 16 + AVATAR / 2, y: BANNER }} />
        <div className="relative rounded-t-xl" style={{ height: BANNER, ...bannerBackground(profile, look) }} />
        <div className="relative flex flex-col gap-3.5 px-4 pb-4">
          <div style={{ marginTop: -AVATAR / 2 }}>
            <ProfileAvatar profile={profile} look={look} size={AVATAR} src={avatarSrc} onClick={onExpand} />
          </div>
          <ProfileName profile={profile} look={look} size={22} />
          {profile.custom_status && <StatusBubble text={profile.custom_status} />}
          {about && (
            <ProfileSectionBlock title="About me">
              <AboutText text={about} />
            </ProfileSectionBlock>
          )}
          {links.length > 0 && <ProfileLinks links={links} />}
          {sections.badges && <RoleTags profile={profile} max={MAX_TAGS} />}
          {(since || sections.accounts) && (
            <p className="m-0 text-xs text-text-tertiary">{[since && `Member since ${since}`, sections.accounts && `Home server ${profile.origin_server}`].filter(Boolean).join(" · ")}</p>
          )}
          <ProfileActions profile={profile} look={look} onMessage={onMessage} onEdit={onEdit} onExpand={onExpand} />
        </div>
      </div>
      {/* An edge, so a dark card does not run into the dark app behind it. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-xl shadow-[inset_0_0_0_1px_var(--color-border-secondary)]" />
    </article>
  );
}
