import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authed } from "../../services/authed";

/** People on other servers who want to follow this account, where it decides who may. */
export interface FollowRequest {
  /** Their address as a link: what the server knows them by. */
  actor: string;
  /** `name@host`, from a server that says. */
  handle?: string | null;
  asked_at: string;
}

interface Followers {
  approval_required: boolean;
  requests: FollowRequest[];
}

const FOLLOWERS = "/api/v1/federation/followers";
const KEY = ["federation", "follow-requests"] as const;

/** `name@host`, or as near as the link alone allows. */
export function followerName({ actor, handle }: FollowRequest): string {
  if (handle) return handle;
  try {
    const { host, pathname } = new URL(actor);
    return `${decodeURIComponent(pathname.split("/").filter(Boolean).at(-1) ?? "").replace(/^@/, "") || "someone"}@${host}`;
  } catch {
    return actor;
  }
}

export const useFollowRequests = () => useQuery({ queryKey: KEY, queryFn: () => authed.query<Followers>("GET", `${FOLLOWERS}/requests`), staleTime: 15_000, retry: false });

export function useFollowerAdmin() {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: KEY });
  return {
    setApproval: useMutation({ mutationFn: (required: boolean) => authed.body("PUT", `${FOLLOWERS}/approval`, { required }), onSuccess }),
    decide: useMutation({ mutationFn: ({ actor, approve }: { actor: string; approve: boolean }) => authed.body("POST", `${FOLLOWERS}/requests`, { actor, approve }), onSuccess }),
  };
}
