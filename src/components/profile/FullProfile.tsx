import { CardEffect, lookOf } from "@pufferblow/spines";
import { ProfileActions } from "./ProfileActions";
import type { ProfileCardProps } from "./ProfileCard";
import { bannerBackground, memberSince } from "./profileData";
import { AboutText, ProfileAvatar, ProfileLinks, ProfileName, ProfileSectionBlock, RoleTags, StatusBubble } from "./ProfileParts";

const AVATAR = 128;

/** Everything on a person's profile at full size. It lays itself out by its own width, so the editor can show it in a column. */
export function FullProfile({ profile, draft, avatarSrc, onMessage, onEdit }: Omit<ProfileCardProps, "onExpand">) {
  const look = lookOf(profile, draft);
  const { sections, links, card_effect } = look.settings;
  const about = profile.about?.trim();
  const since = memberSince(profile);

  return (
    <article aria-label={`${profile.username}'s full profile`} className="@container relative w-full rounded-xl" style={{ background: look.cardBackground }}>
      {/* Clipped by a square box inside the rounded one: Chromium drops the corners of a rounded scroller around a
          second rounded clip with something animated in it. */}
      <div className="relative overflow-hidden">
        <CardEffect effect={card_effect} colour={look.hex} colour2={look.hex2} still={!look.puffsOnHover} centre={{ x: 28 + AVATAR / 2, y: 180 }} />
        <div className="relative h-32 rounded-t-xl @lg:h-[196px]" style={bannerBackground(profile, look)} />
        <div className="relative flex flex-col gap-5 px-5 pb-6 @lg:px-7">
          <div className="flex flex-wrap items-end justify-between gap-4" style={{ marginTop: -AVATAR / 2 }}>
            <ProfileAvatar profile={profile} look={look} size={AVATAR} src={avatarSrc} />
            <div className="min-w-44">
              <ProfileActions profile={profile} look={look} onMessage={onMessage} onEdit={onEdit} />
            </div>
          </div>
          <ProfileName profile={profile} look={look} size={28} />
          {profile.custom_status && <StatusBubble text={profile.custom_status} />}
          <div className="grid gap-x-8 gap-y-5 @lg:grid-cols-[minmax(0,1fr)_200px]">
            <div className="flex min-w-0 flex-col gap-5">
              <ProfileSectionBlock title="About me">
                {about ? <AboutText text={about} /> : <p className="m-0 text-sm text-text-tertiary">{profile.username} hasn&apos;t written anything yet.</p>}
              </ProfileSectionBlock>
              {links.length > 0 && (
                <ProfileSectionBlock title="Links">
                  <ProfileLinks links={links} />
                </ProfileSectionBlock>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-5">
              {sections.badges && (profile.roles_ids ?? []).length > 0 && <RoleTags profile={profile} />}
              {since && (
                <ProfileSectionBlock title="Member since">
                  <p className="m-0 text-sm text-text-body">{since}</p>
                </ProfileSectionBlock>
              )}
              <ProfileSectionBlock title="Home server">
                <p className="m-0 text-sm text-text-body [overflow-wrap:anywhere]">{profile.origin_server}</p>
              </ProfileSectionBlock>
            </div>
          </div>
        </div>
      </div>
      {/* An edge, so a dark card does not run into the dark app behind it. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-xl shadow-[inset_0_0_0_1px_var(--color-border-secondary)]" />
    </article>
  );
}
