import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ApiError } from "../../services/api";
import { authed } from "../../services/authed";
import type { Overview, Period } from "./types";

/** The overview figures, or null from a server that is older than them. */
async function getOverview(days: Period): Promise<Overview | null> {
  try {
    const { overview } = await authed.query<{ overview: Overview }>(
      "GET",
      "/api/v1/system/overview",
      { query: { days, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } },
    );
    return overview;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** The period before stays up while another one loads. */
export const useOverview = (days: Period) =>
  useQuery({
    queryKey: ["admin", "overview", days],
    queryFn: () => getOverview(days),
    placeholderData: keepPreviousData,
    // What waits is dealt with on other screens, and by other people.
    refetchOnMount: "always",
    refetchInterval: 60_000,
    retry: false,
  });
