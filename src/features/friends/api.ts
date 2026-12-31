import { authed } from "../../services/authed";
import { asPresence } from "../members/presence";
import type { BlockedUser, Friend, FriendRequests, RequestOutcome } from "./types";

const FRIENDS = "/api/v1/friends";

interface WireFriend {
  friendship_id: string;
  other_user_id: string;
  other_username: string;
  other_origin_server?: string;
  other_avatar_url?: string | null;
  other_status?: string;
  created_at?: string | null;
}

interface WireBlock {
  blocked_id: string;
  blocked_username: string;
  blocked_origin_server?: string;
  blocked_avatar_url?: string | null;
}

const toFriend = (w: WireFriend): Friend => ({
  friendshipId: w.friendship_id,
  userId: w.other_user_id,
  username: w.other_username,
  host: w.other_origin_server ?? "",
  avatarUrl: w.other_avatar_url ?? null,
  status: asPresence(w.other_status),
  since: w.created_at ?? null,
});

export async function listFriends(): Promise<Friend[]> {
  const { friends } = await authed.query<{ friends: WireFriend[] }>("GET", FRIENDS);
  return (friends ?? []).map(toFriend);
}

export async function listFriendRequests(): Promise<FriendRequests> {
  const res = await authed.query<{ incoming: WireFriend[]; outgoing: WireFriend[] }>("GET", `${FRIENDS}/requests`);
  return { incoming: (res.incoming ?? []).map(toFriend), outgoing: (res.outgoing ?? []).map(toFriend) };
}

/** Who to ask: someone this server knows, or a handle (`name`, or `name@server` for someone elsewhere). */
export type RequestTarget = { userId: string } | { handle: string };

/**
 * Asks someone to be friends. The server answers with whatever there already is between the two of you, so when they
 * had asked first, that request is accepted instead of leaving both waiting.
 */
export async function sendFriendRequest(target: RequestTarget, myId: string | undefined): Promise<RequestOutcome> {
  let json: Record<string, string>;
  if ("userId" in target) json = { target_user_id: target.userId };
  else {
    const [username = "", host] = target.handle.trim().replace(/^@/, "").split("@");
    json = { target_username: username, ...(host ? { target_origin_server: host } : {}) };
  }
  const { friendship } = await authed.query<{ friendship?: { friendship_id: string; requester_id: string; status: string } }>("POST", `${FRIENDS}/requests`, { json });
  if (friendship?.status === "accepted") return "already";
  if (friendship && myId && friendship.requester_id !== myId) {
    await acceptFriendRequest(friendship.friendship_id);
    return "accepted";
  }
  return "sent";
}

export const acceptFriendRequest = (friendshipId: string) =>
  authed.query("POST", `${FRIENDS}/requests/${encodeURIComponent(friendshipId)}/accept`).then(() => undefined);

/** Declines an incoming request or cancels an outgoing one (the backend uses one route for both). */
export const removeFriendRequest = (friendshipId: string) =>
  authed.query("DELETE", `${FRIENDS}/requests/${encodeURIComponent(friendshipId)}`).then(() => undefined);

export const removeFriend = (userId: string) =>
  authed.query("DELETE", `${FRIENDS}/${encodeURIComponent(userId)}`).then(() => undefined);

export async function listBlocks(): Promise<BlockedUser[]> {
  const { blocks } = await authed.query<{ blocks: WireBlock[] }>("GET", `${FRIENDS}/blocks`);
  return (blocks ?? []).map((b) => ({
    userId: b.blocked_id,
    username: b.blocked_username,
    host: b.blocked_origin_server ?? "",
    avatarUrl: b.blocked_avatar_url ?? null,
  }));
}

/** Stops their friend requests and calls, and hides your profile from them. A request of theirs that is waiting goes. */
export const blockUser = (userId: string) =>
  authed.query("POST", `${FRIENDS}/blocks`, { json: { target_user_id: userId } }).then(() => undefined);

export const unblockUser = (userId: string) =>
  authed.query("DELETE", `${FRIENDS}/blocks/${encodeURIComponent(userId)}`).then(() => undefined);
