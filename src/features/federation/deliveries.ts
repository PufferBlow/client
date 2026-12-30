import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { authed } from "../../services/authed";

export type DeliveryStatus = "pending" | "delivered" | "failed";

export const DELIVERY_STATUSES: readonly DeliveryStatus[] = ["pending", "delivered", "failed"];

/** One activity on its way to one inbox. The server never includes what was in it. */
export interface Delivery {
  activity_type: string;
  inbox_url: string;
  status: DeliveryStatus;
  attempts: number;
  last_error: string | null;
  created_at: string;
  /** Only while pending. */
  next_attempt_at: string | null;
}

export interface DeliveryList {
  counts: Record<DeliveryStatus, number>;
  deliveries: Delivery[];
}

/** A time with no zone on it is UTC; reading it as local time would be hours off. */
const utc = (iso: string) => (/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`);

export async function listDeliveries(status: DeliveryStatus | null): Promise<DeliveryList> {
  const body = await authed.query<Partial<DeliveryList>>("GET", "/api/v1/federation/deliveries", { query: status ? { status } : {} });
  return {
    counts: { pending: 0, delivered: 0, failed: 0, ...body.counts },
    deliveries: (body.deliveries ?? []).map((d) => ({
      ...d,
      created_at: utc(d.created_at),
      next_attempt_at: d.next_attempt_at ? utc(d.next_attempt_at) : null,
    })),
  };
}

/** The newest outgoing activities, optionally of one status. The owner only: the server refuses everyone else. */
export function useDeliveries(status: DeliveryStatus | null) {
  return useQuery({
    queryKey: ["federation", "deliveries", status] as const,
    queryFn: () => listDeliveries(status),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: false,
  });
}

/** The server an inbox belongs to. */
export function inboxHost(inboxUrl: string): string {
  try {
    return new URL(inboxUrl).host;
  } catch {
    return inboxUrl;
  }
}
