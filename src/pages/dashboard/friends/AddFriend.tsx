import { useMemo, useState, type FormEvent } from "react";
import { AlertCircle, AtSign, Check, Copy, MessageCircle, UserPlus } from "lucide-react";
import { Button, Input } from "@pufferblow/spines";
import { usePersonMenu } from "../../../components/people/usePersonMenu";
import { useOpenDirectMessage } from "../../../features/dms/hooks";
import { useAcceptFriendRequest, useBlocks, useFriendRequests, useFriends, useSendFriendRequest } from "../../../features/friends/hooks";
import type { RequestOutcome } from "../../../features/friends/types";
import { isOnline, PRESENCE } from "../../../features/members/presence";
import { useMyProfile, useUsers } from "../../../features/users/hooks";
import { copyToClipboard } from "../../../lib/clipboard";
import { isDeletedAccount } from "../../../lib/deletedAccount";
import { elsewhere } from "../../../lib/personName";
import { showToast } from "../../../lib/toast";
import { classifyAuthError } from "../../../utils/authErrors";
import { PeopleSection, PersonRow } from "./PersonRow";

/** People offered before anything is typed; the rest are found by typing. */
const OFFERED = 12;

const said: Record<RequestOutcome, (who: string) => string> = {
  sent: (who) => `Request sent to ${who}.`,
  accepted: (who) => `${who} had already asked you, so you are friends now.`,
  already: (who) => `You and ${who} are friends already.`,
};

/** Adding someone: by name or address, or by picking from the people on this server. */
export function AddFriend() {
  const { data: me } = useMyProfile();
  const { data: users } = useUsers();
  const { data: friends } = useFriends();
  const { data: requests } = useFriendRequests();
  const { data: blocks } = useBlocks();
  const send = useSendFriendRequest();
  const ask = useSendFriendRequest();
  const accept = useAcceptFriendRequest();
  const openDm = useOpenDirectMessage();
  const menu = usePersonMenu();
  const [handle, setHandle] = useState("");
  const [done, setDone] = useState<{ who: string; outcome: RequestOutcome; remote: boolean } | null>(null);
  const home = me?.origin_server;
  const address = me ? `${me.username}@${me.origin_server}` : "";

  const strangers = useMemo(() => {
    const known = new Set([...(friends ?? []), ...(requests?.outgoing ?? []), ...(blocks ?? [])].map((p) => p.userId));
    return (users ?? [])
      .filter((u) => u.user_id !== me?.user_id && !known.has(u.user_id) && !elsewhere(u.origin_server, home) && u.membership_status !== "kicked" && !isDeletedAccount(u.username))
      .sort((a, b) => Number(isOnline(b.status)) - Number(isOnline(a.status)) || a.username.localeCompare(b.username));
  }, [users, friends, requests, blocks, me?.user_id, home]);
  const typed = handle.trim().replace(/^@/, "").toLowerCase();
  const matching = typed ? strangers.filter((u) => u.username.toLowerCase().includes(typed)) : strangers;
  const offered = matching.slice(0, OFFERED);
  const askedMe = new Map((requests?.incoming ?? []).map((r) => [r.userId, r] as const));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const who = handle.trim().replace(/^@/, "");
    if (!who) return;
    const host = who.split("@")[1];
    send.mutate(
      { handle: who },
      {
        onSuccess: (outcome) => {
          setDone({ who, outcome, remote: elsewhere(host, home) !== null });
          setHandle("");
        },
      },
    );
  };

  return (
    <div className="flex w-full max-w-[720px] flex-col gap-7">
      <form onSubmit={submit} aria-label="Add a friend" className="px-3">
        <h2 className="pb-title m-0">Add a friend</h2>
        <p className="m-0 mt-1 text-sm text-text-tertiary">Type their username.</p>
        <div className="mt-3.5 flex gap-2.5">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md bg-background-secondary px-3.5 text-text-tertiary focus-within:outline-2 focus-within:outline-focus">
            <AtSign size={16} aria-hidden="true" className="shrink-0" />
            <Input
              variant="plain"
              autoFocus
              value={handle}
              onChange={(e) => {
                setHandle(e.target.value);
                setDone(null);
                send.reset();
              }}
              placeholder="username"
              aria-label="Friend handle"
              autoCapitalize="none"
              spellCheck={false}
              className="min-w-0 flex-1 border-0 bg-transparent text-sm text-text outline-none placeholder:text-text-muted"
            />
          </label>
          <Button type="submit" className="h-11" loading={send.isPending} disabled={!typed}>
            Send request
          </Button>
        </div>
        {done && (
          <div role="status" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <span className="flex items-center gap-1.5 text-success">
              <Check size={15} aria-hidden="true" className="shrink-0" />
              {said[done.outcome](done.who)}
            </span>
            {done.remote && done.outcome === "sent" && (
              <>
                <span className="text-text-tertiary">Their server can&apos;t show it to them yet, so tell them in a message.</span>
                <Button type="button" variant="secondary" size="sm" loading={openDm.isPending} onClick={() => openDm.mutate(done.who)}>
                  <MessageCircle size={14} aria-hidden="true" />
                  Message {done.who}
                </Button>
              </>
            )}
          </div>
        )}
        {send.error && (
          <p role="alert" className="pb-error m-0 mt-3 flex items-center gap-1.5 text-sm">
            <AlertCircle size={15} aria-hidden="true" />
            {classifyAuthError(send.error, "Couldn't send the request.").message}
          </p>
        )}
        {address && (
          <p className="m-0 mt-3 flex items-center gap-1.5 text-sm text-text-tertiary">
            Your own address is <span className="font-semibold text-text-body">{address}</span>
            <Button
              type="button"
              variant="plain"
              aria-label="Copy your address"
              title="Copy"
              onClick={() => void copyToClipboard(address).then((ok) => showToast(ok ? "Address copied." : "Couldn't copy to the clipboard.", ok ? "info" : "error"))}
              className="grid size-7 place-items-center rounded-md bg-transparent text-text-tertiary hover:bg-surface-secondary hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
            >
              <Copy size={14} aria-hidden="true" />
            </Button>
          </p>
        )}
      </form>

      {offered.length > 0 && (
        <PeopleSection title="People on this server">
          {offered.map((u) => {
            const request = askedMe.get(u.user_id);
            const person = { userId: u.user_id, username: u.username, host: u.origin_server, avatarUrl: u.avatar_url, status: u.status };
            const failed = { onError: (error: Error) => showToast(classifyAuthError(error, "Couldn't send the request.").message, "error") };
            return (
              <PersonRow key={u.user_id} person={person} profile={u} home={home} subtitle={request ? "Asked to be friends" : u.custom_status?.trim() || PRESENCE[u.status].label} onMenu={(point) => menu.open({ person, ...point })}>
                {request ? (
                  <Button size="sm" aria-label={`Accept ${u.username}`} disabled={accept.isPending} onClick={() => accept.mutate(request.friendshipId, failed)}>
                    <Check size={15} aria-hidden="true" />
                    Accept
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Add ${u.username}`}
                    disabled={ask.isPending}
                    onClick={() => ask.mutate({ userId: u.user_id }, { ...failed, onSuccess: (outcome) => showToast(said[outcome](u.username)) })}
                  >
                    <UserPlus size={15} aria-hidden="true" />
                    Add
                  </Button>
                )}
              </PersonRow>
            );
          })}
          {matching.length > offered.length && <li className="px-3 pt-2 text-xs text-text-muted">And {matching.length - offered.length} more. Type a name to find them.</li>}
        </PeopleSection>
      )}
      {menu.node}
    </div>
  );
}
