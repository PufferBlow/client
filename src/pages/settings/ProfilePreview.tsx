import { lookOf, type ProfileSettings, Tabs, TabsContent, TabsList, TabsTrigger } from "@pufferblow/spines";
import { Avatar } from "../../components/dashboard/Avatar";
import { MemberFace } from "../../components/dashboard/MemberList";
import { FullProfile } from "../../components/profile/FullProfile";
import { ProfileCard } from "../../components/profile/ProfileCard";
import type { UserProfile } from "../../features/users/types";

/** The profile as other people will see it, in the three places it shows. */
export function ProfilePreview({ profile, draft, avatarSrc }: { profile: UserProfile; draft: ProfileSettings; avatarSrc?: string }) {
  const look = lookOf(profile, draft);
  return (
    <Tabs defaultValue="card" className="flex flex-col gap-3">
      <TabsList aria-label="Preview">
        <TabsTrigger value="card">Card</TabsTrigger>
        <TabsTrigger value="full">Full profile</TabsTrigger>
        <TabsTrigger value="chat">In chat</TabsTrigger>
      </TabsList>
      <TabsContent value="card" className="grid place-items-center rounded-lg bg-background p-6">
        <ProfileCard profile={profile} draft={draft} avatarSrc={avatarSrc} />
      </TabsContent>
      <TabsContent value="full" className="rounded-lg bg-background p-3">
        <FullProfile profile={profile} draft={draft} avatarSrc={avatarSrc} />
      </TabsContent>
      <TabsContent value="chat" className="flex flex-col gap-5 rounded-lg bg-background p-4">
        <div className="flex gap-3.5 rounded-md bg-surface p-3">
          <Avatar name={profile.username} src={profile.avatar_url} resolvedSrc={avatarSrc} seed={profile.user_id} size={40} frame={look.ringSmall} />
          <div className="min-w-0">
            <span
              className="pb-username"
              style={{
                color: look.hex,
                ...(draft.name_font !== "barlow" && { font: look.nameStyle.fontSmall, letterSpacing: look.nameStyle.letterSpacing, textTransform: look.nameStyle.textTransform }),
                ...look.namePaint,
              }}
            >
              {profile.username}
            </span>
            <p className="pb-message-body m-0">This is how you look when you say something.</p>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 rounded-md bg-background-secondary p-2.5">
          <span className="pb-section-label px-1.5 pb-1">In the member list</span>
          <div className="relative isolate flex w-full items-center gap-2.5 overflow-hidden rounded-sm p-1.5">
            <MemberFace member={profile} draft={draft} avatarSrc={avatarSrc} />
          </div>
        </div>
      </TabsContent>
    </Tabs>
  );
}
