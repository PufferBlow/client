import { personHandle, personName } from "../../lib/personName";
import type { SearchPerson } from "./ChannelSearch";

/** Someone `from:` and `mentions:` can name: by the name they go by, and where they are from when that is elsewhere. */
export function searchPerson(user: { user_id: string; username: string; origin_server?: string | null; avatar_url?: string | null }, home: string | undefined): SearchPerson {
  const person = { username: user.username, host: user.origin_server };
  const handle = personHandle(person, home);
  return { id: user.user_id, name: personName(person, home), ...(handle !== user.username && { handle, username: user.username }), avatarUrl: user.avatar_url };
}
