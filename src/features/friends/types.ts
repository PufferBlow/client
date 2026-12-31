import type { PresenceStatus } from "../users/types";

/** A person in a friendship relation (friend, or either side of a request). */
export interface Friend {
  friendshipId: string;
  userId: string;
  username: string;
  /** Home instance; empty for users on this instance. */
  host: string;
  avatarUrl: string | null;
  status: PresenceStatus;
  /** When the request was sent, or null from a server that does not say. */
  since: string | null;
}

/** What came of asking: sent, or it turned out they had asked first or were a friend already. */
export type RequestOutcome = "sent" | "accepted" | "already";

export interface FriendRequests {
  incoming: Friend[];
  outgoing: Friend[];
}

export interface BlockedUser {
  userId: string;
  username: string;
  host: string;
  avatarUrl: string | null;
}
