import { Check, MessageCircle, X } from "lucide-react";
import { Button, ErrorState, LoadingState } from "@pufferblow/spines";
import { PufferEmpty } from "../../../components/people/PufferEmpty";
import { usePersonMenu } from "../../../components/people/usePersonMenu";
import { peerHandle } from "../../../features/dms/api";
import { useOpenDirectMessage } from "../../../features/dms/hooks";
import { useAcceptFriendRequest, useFriendRequests, useRemoveFriendRequest } from "../../../features/friends/hooks";
import type { Friend } from "../../../features/friends/types";
import { fromNow } from "../../../features/members/lastSeen";
import { elsewhere, personName } from "../../../lib/personName";
import { showToast } from "../../../lib/toast";
import { classifyAuthError } from "../../../utils/authErrors";
import { PeopleSection, PersonRow } from "./PersonRow";
import { usePeople } from "./usePeople";

const failed = (message: string) => ({ onError: (error: Error) => showToast(classifyAuthError(error, message).message, "error") });
const asked = (r: Friend, who: string) => (r.since ? `${who} ${fromNow(r.since)}` : who);

/** Requests both ways: the ones waiting for you, then the ones you are waiting on. */
export function PendingList() {
  const { data, isPending, error, refetch } = useFriendRequests();
  const accept = useAcceptFriendRequest();
  const dismiss = useRemoveFriendRequest();
  const openDm = useOpenDirectMessage();
  const { profiles, home } = usePeople();
  const menu = usePersonMenu();

  if (isPending) return <LoadingState message="Loading requests…" />;
  if (error) return <ErrorState title="Couldn't load requests" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />;
  if (data.incoming.length === 0 && data.outgoing.length === 0)
    return (
      <PufferEmpty face="wink" title="No pending requests">
        Requests you get, and ones you are waiting on, are kept here.
      </PufferEmpty>
    );

  const busy = accept.isPending || dismiss.isPending;
  const shared = (r: Friend) => ({ person: r, profile: profiles.get(r.userId), home, onMenu: (point: { x: number; y: number }) => menu.open({ person: r, ...point }) });
  return (
    <>
      {data.incoming.length > 0 && (
        <PeopleSection title={`Waiting for you — ${data.incoming.length}`}>
          {data.incoming.map((r) => (
            <PersonRow key={r.friendshipId} {...shared(r)} subtitle={asked(r, "Asked to be friends")}>
              <Button variant="ghost" size="sm" aria-label={`Decline ${personName(r, home)}`} disabled={busy} onClick={() => dismiss.mutate(r.friendshipId, failed("Couldn't decline the request."))}>
                <X size={15} aria-hidden="true" />
                Decline
              </Button>
              <Button size="sm" aria-label={`Accept ${personName(r, home)}`} disabled={busy} onClick={() => accept.mutate(r.friendshipId, failed("Couldn't accept the request."))}>
                <Check size={15} aria-hidden="true" />
                Accept
              </Button>
            </PersonRow>
          ))}
        </PeopleSection>
      )}
      {data.outgoing.length > 0 && (
        <PeopleSection title={`Sent — ${data.outgoing.length}`}>
          {data.outgoing.map((r) => {
            const remote = elsewhere(r.host, home) !== null;
            return (
              <PersonRow key={r.friendshipId} {...shared(r)} subtitle={remote ? "Requests don't reach other servers yet. Send a message instead." : asked(r, "You asked")}>
                {remote && (
                  <Button variant="secondary" size="sm" aria-label={`Message ${personName(r, home)}`} disabled={openDm.isPending} onClick={() => openDm.mutate(peerHandle(r, home), failed("Couldn't open the conversation."))}>
                    <MessageCircle size={15} aria-hidden="true" />
                    Message
                  </Button>
                )}
                <Button variant="ghost" size="sm" aria-label={`Cancel request to ${personName(r, home)}`} disabled={busy} onClick={() => dismiss.mutate(r.friendshipId, failed("Couldn't cancel the request."))}>
                  Cancel
                </Button>
              </PersonRow>
            );
          })}
        </PeopleSection>
      )}
      {menu.node}
    </>
  );
}
