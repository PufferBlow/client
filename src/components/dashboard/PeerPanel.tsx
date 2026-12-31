import { Maximize2 } from "lucide-react";
import { Button, CardEffect, lookOf } from "@pufferblow/spines";
import type { CardProfile } from "../profile/profileData";
import { bannerBackground, memberSince } from "../profile/profileData";
import { useProfileCard } from "../profile/profileCardContext";
import { AboutText, ProfileAvatar, ProfileLinks, ProfileName, ProfileSectionBlock, RoleTags, StatusBubble } from "../profile/ProfileParts";
import { RelationButton } from "../people/RelationButton";
import { isDeletedAccount } from "../../lib/deletedAccount";

const AVATAR = 84;
const BANNER = 116;

/** The person you are talking to, beside the conversation, in the look they chose. `listed`: this server has a full profile for them. */
export function PeerPanel({ profile, listed }: { profile: CardProfile; listed: boolean }) {
  const profileCard = useProfileCard();
  const look = lookOf(profile);
  const { sections, links, card_effect } = look.settings;
  const about = profile.about?.trim();
  const since = memberSince(profile);
  const expand = listed ? () => profileCard.openFull(profile.user_id) : undefined;

  return (
    <aside
      aria-label={`About ${profile.username}`}
      className="relative w-[300px] shrink-0 overflow-hidden rounded-lg max-lg:fixed max-lg:inset-y-2 max-lg:right-2 max-lg:z-20 max-lg:shadow-modal"
      style={{ background: look.cardBackground }}
    >
      <div className="relative h-full overflow-y-auto">
        <div className="relative min-h-full overflow-hidden">
          <CardEffect effect={card_effect} colour={look.hex} colour2={look.hex2} still={!look.puffsOnHover} centre={{ x: 20 + AVATAR / 2, y: BANNER }} />
          <div className="relative" style={{ height: BANNER, ...bannerBackground(profile, look) }} />
          <div className="relative flex flex-col gap-4 px-5 pb-5">
            <div style={{ marginTop: -AVATAR / 2 }}>
              <ProfileAvatar profile={profile} look={look} size={AVATAR} onClick={expand} />
            </div>
            <ProfileName profile={profile} look={look} size={22} />
            {profile.custom_status && <StatusBubble text={profile.custom_status} />}
            {!isDeletedAccount(profile.username) && <RelationButton userId={profile.user_id} name={profile.username} sayFriends className="w-full" />}
            {about && (
              <ProfileSectionBlock title="About me">
                <AboutText text={about} />
              </ProfileSectionBlock>
            )}
            {links.length > 0 && (
              <ProfileSectionBlock title="Links">
                <ProfileLinks links={links} />
              </ProfileSectionBlock>
            )}
            {sections.badges && <RoleTags profile={profile} />}
            {since && (
              <ProfileSectionBlock title="Member since">
                <p className="m-0 text-sm text-text-body">{since}</p>
              </ProfileSectionBlock>
            )}
            {expand && (
              <Button variant="secondary" size="sm" className="h-9 w-full bg-text/10 hover:bg-text/20" onClick={expand}>
                <Maximize2 size={14} aria-hidden="true" />
                Full profile
              </Button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
