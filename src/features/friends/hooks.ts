import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { userKeys } from "../users/hooks";
import type { UserProfile } from "../users/types";
import {
  acceptFriendRequest,
  blockUser,
  listBlocks,
  listFriendRequests,
  listFriends,
  removeFriend,
  removeFriendRequest,
  sendFriendRequest,
  unblockUser,
  type RequestTarget,
} from "./api";
import type { Friend } from "./types";

export const friendKeys = {
  all: ["friends"] as const,
  list: ["friends", "list"] as const,
  requests: ["friends", "requests"] as const,
  blocks: ["friends", "blocks"] as const,
};

export const useFriends = () => useQuery({ queryKey: friendKeys.list, queryFn: listFriends, staleTime: 30_000 });
export const useFriendRequests = () => useQuery({ queryKey: friendKeys.requests, queryFn: listFriendRequests, staleTime: 30_000 });
export const useBlocks = () => useQuery({ queryKey: friendKeys.blocks, queryFn: listBlocks, staleTime: 30_000 });

/** A mutation that refreshes every friends query when it succeeds. */
function useFriendMutation<TVariables, TResult = void>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: friendKeys.all }),
  });
}

export function useSendFriendRequest() {
  const queryClient = useQueryClient();
  return useFriendMutation((target: RequestTarget) => sendFriendRequest(target, queryClient.getQueryData<UserProfile>(userKeys.profile)?.user_id));
}
export const useAcceptFriendRequest = () => useFriendMutation(acceptFriendRequest);
export const useRemoveFriendRequest = () => useFriendMutation(removeFriendRequest);
export const useRemoveFriend = () => useFriendMutation(removeFriend);
export const useBlockUser = () => useFriendMutation(blockUser);
export const useUnblockUser = () => useFriendMutation(unblockUser);

export type Relation = "friend" | "incoming" | "outgoing" | "none";

/** What someone is to you. `ready` is false until the lists that say so have loaded. */
export function useRelation(userId: string | undefined): { relation: Relation; friendship: Friend | undefined; blocked: boolean; ready: boolean } {
  const friends = useFriends();
  const requests = useFriendRequests();
  const blocks = useBlocks();
  const find = (list: Friend[] | undefined) => (userId ? list?.find((f) => f.userId === userId) : undefined);
  const friend = find(friends.data);
  const incoming = find(requests.data?.incoming);
  const outgoing = find(requests.data?.outgoing);
  return {
    relation: friend ? "friend" : incoming ? "incoming" : outgoing ? "outgoing" : "none",
    friendship: friend ?? incoming ?? outgoing,
    blocked: blocks.data?.some((b) => b.userId === userId) ?? false,
    ready: friends.data !== undefined && requests.data !== undefined,
  };
}
