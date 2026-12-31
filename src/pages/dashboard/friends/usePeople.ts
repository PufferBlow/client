import { useMemo } from "react";
import { useMyProfile, useUsers } from "../../../features/users/hooks";
import type { UserProfile } from "../../../features/users/types";

/** The profiles this server lists, by user id, and your own home server. */
export function usePeople(): { profiles: ReadonlyMap<string, UserProfile>; home: string | undefined } {
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();
  const profiles = useMemo(() => new Map((users ?? []).map((u) => [u.user_id, u] as const)), [users]);
  return { profiles, home: me?.origin_server };
}
