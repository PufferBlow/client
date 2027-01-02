import { useState } from "react";
import { ErrorState, LoadingState } from "@pufferblow/spines";
import { canManageInvites, canOpenScreen } from "../../../features/admin/access";
import { useInstanceHealth } from "../../../features/health/hooks";
import { findIssues } from "../../../features/health/summary";
import { useOverview } from "../../../features/overview/hooks";
import type { Period } from "../../../features/overview/types";
import { tasksFrom } from "../../../features/overview/words";
import { useServerInfo } from "../../../features/server/hooks";
import { useMyProfile } from "../../../features/users/hooks";
import { isServerOwner } from "../../../features/users/roles";
import { classifyAuthError } from "../../../utils/authErrors";
import { ActivityCard } from "./ActivityCard";
import { AttentionCard } from "./AttentionCard";
import { ChangesCard } from "./ChangesCard";
import { ChannelsCard } from "./ChannelsCard";
import { PeopleCard } from "./PeopleCard";
import { ServerCard } from "./ServerCard";

/** What an owner opens the control panel to find out: does anything need me, do people use this, and what changed. */
export function OverviewSection() {
  const [period, setPeriod] = useState<Period>(30);
  const { data: me } = useMyProfile();
  const { data: info } = useServerInfo();
  const health = useInstanceHealth();
  const overview = useOverview(period);

  if (overview.isPending) return <LoadingState message="Loading the overview…" shape="cards" />;

  const owner = isServerOwner(me);
  const mayOpen = (screen: string) => owner || canOpenScreen(screen, me?.resolved_privileges);
  const figures = overview.data;
  const unknown = [health.error && "the server's health", overview.error && "requests and reports"].filter(Boolean);

  return (
    <div className="flex flex-1 flex-col gap-3">
      <AttentionCard
        tasks={tasksFrom(health.data ? findIssues(health.data) : [], figures?.waiting)}
        checking={health.isPending}
        unknown={unknown.length > 0 ? `Couldn't check ${unknown.join(" or ")} just now.` : null}
        mayOpen={mayOpen}
      />
      {figures ? (
        <ActivityCard overview={figures} period={period} onPeriod={setPeriod} loading={overview.isPlaceholderData} mayInvite={owner || canManageInvites(me?.resolved_privileges)} />
      ) : overview.error ? (
        <ErrorState title="Couldn't load the activity" message={classifyAuthError(overview.error, "Try again.").message} onRetry={() => void overview.refetch()} />
      ) : (
        <p className="m-0 rounded-lg bg-background-secondary p-5 text-sm text-text-tertiary">This server is too old to say how busy it is. Update it to see activity, channels and new members here.</p>
      )}
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          {figures && <ChannelsCard overview={figures} mayOpen={mayOpen("channels")} />}
          {mayOpen("audit") && <ChangesCard />}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          {figures && <PeopleCard people={figures.newest} mayOpen={mayOpen("members")} />}
          <ServerCard info={info} health={health.data} members={figures?.members ?? info?.members_count ?? null} mayOpen={mayOpen} />
        </div>
      </div>
    </div>
  );
}
