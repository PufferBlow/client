import { Button, ErrorState, LoadingState } from "@pufferblow/spines";
import { PufferEmpty } from "../../../components/people/PufferEmpty";
import { useBlocks, useUnblockUser } from "../../../features/friends/hooks";
import { BLOCK_MEANS } from "../../../features/friends/words";
import { personName } from "../../../lib/personName";
import { classifyAuthError } from "../../../utils/authErrors";
import { PeopleSection, PersonRow } from "./PersonRow";
import { usePeople } from "./usePeople";

export function BlockedList() {
  const { data, isPending, error, refetch } = useBlocks();
  const unblock = useUnblockUser();
  const { home } = usePeople();

  if (isPending) return <LoadingState message="Loading blocked users…" />;
  if (error) return <ErrorState title="Couldn't load blocked users" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />;
  if (data.length === 0)
    return (
      <PufferEmpty face="grumpy" title="You haven't blocked anyone">
        You can block someone by right-clicking their name in your friends or conversations.
      </PufferEmpty>
    );

  return (
    <>
      <p className="m-0 px-3 text-sm text-text-tertiary">{BLOCK_MEANS}</p>
      <PeopleSection title={`Blocked — ${data.length}`}>
        {data.map((b) => (
          <PersonRow key={b.userId} person={b} profile={undefined} home={home}>
            <Button variant="secondary" size="sm" aria-label={`Unblock ${personName(b, home)}`} loading={unblock.isPending && unblock.variables === b.userId} onClick={() => unblock.mutate(b.userId)}>
              Unblock
            </Button>
          </PersonRow>
        ))}
      </PeopleSection>
    </>
  );
}
