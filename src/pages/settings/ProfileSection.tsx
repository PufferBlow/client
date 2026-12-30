import type { UserProfile } from "../../features/users/types";
import { CustomizeProfile } from "./CustomizeProfile";

export function ProfileSection({ profile }: { profile: UserProfile }) {
  return <CustomizeProfile key={profile.user_id} profile={profile} />;
}
