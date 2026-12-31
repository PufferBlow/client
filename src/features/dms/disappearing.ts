import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authed } from "../../services/authed";

/** How long messages in a conversation stay before the server deletes them: seconds, or null for good. */
export type KeepFor = number | null;

const HOUR = 3_600;
const DAY = 24 * HOUR;

export const KEEP_CHOICES: readonly { seconds: KeepFor; label: string }[] = [
  { seconds: HOUR, label: "1 hour" },
  { seconds: DAY, label: "1 day" },
  { seconds: 7 * DAY, label: "1 week" },
  { seconds: 30 * DAY, label: "30 days" },
  { seconds: null, label: "Forever" },
];

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** "1 day", "3 hours"; "Forever" when nothing is deleted. */
export function keepForLabel(seconds: KeepFor): string {
  const choice = KEEP_CHOICES.find((c) => c.seconds === seconds);
  if (choice) return choice.label;
  const n = seconds ?? 0;
  if (n % DAY === 0) return plural(n / DAY, "day");
  if (n % HOUR === 0) return plural(n / HOUR, "hour");
  return plural(Math.max(1, Math.round(n / 60)), "minute");
}

export const dmSettingsKeys = { conversation: (id: string) => ["dms", "settings", id] as const };

interface WireSettings {
  settings: { disappear_after_seconds: number | null };
}
const path = (id: string) => `/api/v1/dms/conversations/${encodeURIComponent(id)}/settings`;

/** Asked once there is a conversation to ask about: one nobody has written in has no settings yet. */
export function useKeepFor(conversationId: string, enabled: boolean) {
  return useQuery({
    queryKey: dmSettingsKeys.conversation(conversationId),
    queryFn: async (): Promise<KeepFor> => (await authed.query<WireSettings>("GET", path(conversationId))).settings.disappear_after_seconds,
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

/** Changes it for both people. Messages already sent keep the time they had. */
export function useSetKeepFor(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (seconds: KeepFor) => authed.body<WireSettings>("PATCH", path(conversationId), { disappear_after_seconds: seconds }),
    onSuccess: ({ settings }) => queryClient.setQueryData<KeepFor>(dmSettingsKeys.conversation(conversationId), settings.disappear_after_seconds),
  });
}
