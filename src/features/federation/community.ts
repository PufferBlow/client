import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authed } from "../../services/authed";
import type { JoinMode } from "../server/types";

/** The server as an account that people on other software can follow to join, for its owner. */
export interface Community {
  enabled: boolean;
  name: string;
  /** `name@host`: what people elsewhere search for. */
  address: string;
  /** How many joined by following it. */
  followers: number;
  join_mode: JoinMode;
}

const COMMUNITY = "/api/v1/federation/community";
const KEY = ["federation", "community"] as const;

export const useCommunity = () => useQuery({ queryKey: KEY, queryFn: () => authed.query<Community>("GET", COMMUNITY), staleTime: 15_000, retry: false });

export function useChangeCommunity() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: { enabled?: boolean; name?: string }) => authed.body<Community>("PUT", COMMUNITY, change),
    onSuccess: (now) => queryClient.setQueryData(KEY, now),
  });
}
