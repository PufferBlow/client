import { Button, ErrorState, LoadingState } from "@pufferblow/spines";
import { Paged } from "../../components/ui/Paged";
import { Avatar } from "../../components/dashboard/Avatar";
import { FeedbackLine, SettingsCard, SwitchRow } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { followerName, useFollowerAdmin, useFollowRequests, type FollowRequest } from "../../features/federation/followers";
import { ago } from "../../features/health/format";
import { ApiError } from "../../services/api";
import { classifyAuthError } from "../../utils/authErrors";

/** Who on other servers may follow this account, and an answer for those who ask. */
export function PrivacySection() {
  const { data, isPending, error, refetch } = useFollowRequests();
  const { setApproval, decide } = useFollowerAdmin();
  const save = useSave("Saved.");

  const answer = ({ actor }: FollowRequest, approve: boolean) => void save.run(() => decide.mutateAsync({ actor, approve }).then(() => undefined));

  return (
    <SettingsCard title="Followers from other servers" description="People elsewhere, on Mastodon for example, can follow you. Following does not let them into this server's channels.">
      {isPending ? (
        <LoadingState message="Loading your followers…" shape="form" />
      ) : error instanceof ApiError && error.status === 404 ? (
        <p className="pb-meta m-0 text-sm">This server is too old to let you choose who follows you.</p>
      ) : error || !data ? (
        <ErrorState title="Couldn't load this" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
      ) : (
        <>
          <SwitchRow
            label="Approve followers yourself"
            hint="Off, anyone can follow you. On, they wait here until you let them."
            checked={setApproval.isPending ? setApproval.variables : data.approval_required}
            onChange={(on) => void save.run(() => setApproval.mutateAsync(on).then(() => undefined))}
          />
          <FeedbackLine feedback={save.feedback} />
          {(data.approval_required || data.requests.length > 0) && (
            <div className="flex flex-col gap-2">
              <h3 className="m-0 text-sm font-semibold text-text">Waiting for you</h3>
              {data.requests.length === 0 ? (
                <p className="pb-meta m-0 text-sm">Nobody right now.</p>
              ) : (
                <Paged label="Follow request pages" items={data.requests}>
                  {(rows) => (
                    <ul className="m-0 flex list-none flex-col gap-1 p-0">
                      {rows.map((request) => {
                        const name = followerName(request);
                        return (
                          <li key={request.actor} className="flex flex-wrap items-center gap-3 py-1.5">
                            <Avatar name={name} src={null} seed={request.actor} size={36} />
                            <span className="min-w-40 flex-1 leading-tight">
                              <a href={request.actor} target="_blank" rel="noreferrer noopener" className="block break-all text-sm font-semibold text-text no-underline hover:underline">
                                {name}
                              </a>
                              <span className="pb-meta text-xs">Asked {ago(request.asked_at)}</span>
                            </span>
                            <span className="flex gap-2">
                              <Button size="sm" variant="secondary" disabled={decide.isPending} aria-label={`Decline ${name}`} onClick={() => answer(request, false)}>
                                Decline
                              </Button>
                              <Button size="sm" disabled={decide.isPending} aria-label={`Approve ${name}`} onClick={() => answer(request, true)}>
                                Approve
                              </Button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Paged>
              )}
            </div>
          )}
        </>
      )}
    </SettingsCard>
  );
}
