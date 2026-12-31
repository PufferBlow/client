import { Check, Clock, UserPlus, Users } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { useAcceptFriendRequest, useRelation, useRemoveFriendRequest, useSendFriendRequest } from "../../features/friends/hooks";
import { showToast } from "../../lib/toast";
import { classifyAuthError } from "../../utils/authErrors";

/** What you are to each other, as the one thing to do about it: add, accept, or cancel. Between friends there is nothing to do, so nothing shows unless `sayFriends`. */
export function RelationButton({ userId, name, sayFriends = false, className = "" }: { userId: string; name: string; sayFriends?: boolean; className?: string }) {
  const { relation, friendship, blocked, ready } = useRelation(userId);
  const send = useSendFriendRequest();
  const accept = useAcceptFriendRequest();
  const cancel = useRemoveFriendRequest();
  const failed = (message: string) => ({ onError: (error: Error) => showToast(classifyAuthError(error, message).message, "error") });

  if (!ready) return null;
  if (blocked) return <span className={`flex h-9 items-center text-sm text-error-text ${className}`}>You blocked {name}</span>;
  if (relation === "friend")
    return sayFriends ? (
      <span className={`flex h-9 items-center gap-2 text-sm text-text-tertiary ${className}`}>
        <Users size={15} aria-hidden="true" />
        Friends
      </span>
    ) : null;
  if (relation === "incoming")
    return (
      <Button size="sm" className={`h-9 ${className}`} loading={accept.isPending} onClick={() => accept.mutate(friendship!.friendshipId, failed("Couldn't accept the request."))}>
        <Check size={15} aria-hidden="true" />
        Accept friend request
      </Button>
    );
  if (relation === "outgoing")
    return (
      <Button variant="secondary" size="sm" className={`h-9 ${className}`} loading={cancel.isPending} title="Cancel the request" onClick={() => cancel.mutate(friendship!.friendshipId, failed("Couldn't cancel the request."))}>
        <Clock size={15} aria-hidden="true" />
        Request sent
      </Button>
    );
  return (
    <Button size="sm" className={`h-9 ${className}`} loading={send.isPending} onClick={() => send.mutate({ userId }, failed("Couldn't send the request."))}>
      <UserPlus size={15} aria-hidden="true" />
      Add friend
    </Button>
  );
}
