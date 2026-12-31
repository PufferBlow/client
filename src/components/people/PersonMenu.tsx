import { AtSign, Ban, Check, CheckCheck, Fingerprint, MessageCircle, Phone, Pin, PinOff, UserMinus, UserPlus, UserRound, X } from "lucide-react";
import { Button, Modal } from "@pufferblow/spines";
import { isCallActive, useCall } from "../../features/calls/callContext";
import { peerHandle, type Conversation } from "../../features/dms/api";
import { useOpenDirectMessage } from "../../features/dms/hooks";
import { useShelf } from "../../features/dms/shelf";
import { markDmRead } from "../../features/dms/unread";
import { BLOCK_MEANS } from "../../features/friends/words";
import { useAcceptFriendRequest, useBlockUser, useRelation, useRemoveFriend, useRemoveFriendRequest, useSendFriendRequest, useUnblockUser } from "../../features/friends/hooks";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { copyToClipboard } from "../../lib/clipboard";
import { isDeletedAccount } from "../../lib/deletedAccount";
import { personAddress, personName } from "../../lib/personName";
import { showToast } from "../../lib/toast";
import { classifyAuthError } from "../../utils/authErrors";
import { useProfileCard } from "../profile/profileCardContext";
import { ContextMenu, type MenuEntry } from "../ui/ContextMenu";

export interface MenuPerson {
  userId: string;
  username: string;
  host: string;
}

export interface MenuTarget {
  person: MenuPerson;
  x: number;
  y: number;
  /** Their conversation, when the menu is opened from its row. */
  conversation?: Conversation;
  unread?: number;
}

const report = (message: string) => ({ onError: (error: Error) => showToast(classifyAuthError(error, message).message, "error") });

export function PersonMenu({ target, onAsk, onClosed, onClose }: { target: MenuTarget; onAsk: (ask: { what: "remove" | "block"; person: MenuPerson }) => void; onClosed?: (conversation: Conversation) => void; onClose: () => void }) {
  const { person, conversation, unread = 0 } = target;
  const { data: me } = useMyProfile();
  const { data: users } = useUsers();
  const profileCard = useProfileCard();
  const call = useCall();
  const openDm = useOpenDirectMessage();
  const { shelf, pin, close } = useShelf();
  const { relation, friendship, blocked, ready } = useRelation(person.userId);
  const send = useSendFriendRequest();
  const accept = useAcceptFriendRequest();
  const dismiss = useRemoveFriendRequest();
  const unblock = useUnblockUser();

  const home = me?.origin_server;
  const name = personName(person, home);
  const gone = isDeletedAccount(person.username);
  const known = users?.some((u) => u.user_id === person.userId) ?? false;
  const pinned = conversation ? shelf.pinned.includes(conversation.id) : false;
  const copy = async (text: string, done: string) => showToast((await copyToClipboard(text)) ? done : "Couldn't copy to the clipboard.");

  const item = (id: string, label: string, Icon: typeof X, onSelect: () => void, more: { danger?: boolean; disabled?: boolean } = {}): MenuEntry => ({ kind: "item", id, label, icon: <Icon size={15} />, onSelect, ...more });

  const go: MenuEntry[] = [
    ...(conversation ? [] : [item("message", "Message", MessageCircle, () => openDm.mutate(peerHandle(person, home), report(`Couldn't open a conversation with ${name}.`)))]),
    ...(known && !gone ? [item("profile", "View profile", UserRound, () => profileCard.openFull(person.userId))] : []),
    ...(gone || blocked ? [] : [item("call", "Start a call", Phone, () => void call.startCall({ userId: person.userId, name }), { disabled: isCallActive(call) })]),
  ];
  const list: MenuEntry[] = conversation
    ? [
        ...(unread > 0 && me ? [item("read", "Mark as read", CheckCheck, () => markDmRead(me.user_id, conversation.id))] : []),
        item("pin", pinned ? "Unpin from the top" : "Pin to the top", pinned ? PinOff : Pin, () => pin(conversation.id, !pinned)),
        item("close", "Close conversation", X, () => {
          close(conversation);
          onClosed?.(conversation);
        }),
      ]
    : [];
  const friend: MenuEntry[] =
    !ready || gone
      ? []
      : relation === "none"
        ? blocked
          ? []
          : [
              item("add", "Add friend", UserPlus, () =>
                send.mutate({ userId: person.userId }, { ...report("Couldn't send the request."), onSuccess: (outcome) => showToast(outcome === "sent" ? `Friend request sent to ${name}.` : `You and ${name} are friends.`) }),
              ),
            ]
        : relation === "incoming"
          ? [
              item("accept", "Accept friend request", Check, () => accept.mutate(friendship!.friendshipId, report("Couldn't accept the request."))),
              item("decline", "Decline friend request", X, () => dismiss.mutate(friendship!.friendshipId, report("Couldn't decline the request."))),
            ]
          : relation === "outgoing"
            ? [item("cancel", "Cancel friend request", X, () => dismiss.mutate(friendship!.friendshipId, report("Couldn't cancel the request.")))]
            : [];
  const copies: MenuEntry[] = [
    ...(gone ? [] : [item("copy-handle", "Copy address", AtSign, () => void copy(personAddress(person, home), "Address copied."))]),
    item("copy-id", "Copy user ID", Fingerprint, () => void copy(person.userId, "User ID copied.")),
  ];
  const last: MenuEntry[] = gone
    ? []
    : [
        ...(relation === "friend" ? [item("remove", "Remove friend", UserMinus, () => onAsk({ what: "remove", person }), { danger: true })] : []),
        blocked ? item("unblock", "Unblock", Ban, () => unblock.mutate(person.userId, report("Couldn't unblock them."))) : item("block", "Block", Ban, () => onAsk({ what: "block", person }), { danger: true }),
      ];

  const entries = [go, list, friend, copies, last]
    .filter((group) => group.length > 0)
    .flatMap((group, i): MenuEntry[] => (i === 0 ? group : [{ kind: "separator", id: `line-${i}` }, ...group]));

  return <ContextMenu x={target.x} y={target.y} entries={entries} label={`Actions for ${name}`} onClose={onClose} />;
}

export function RemoveFriendDialog({ person, onClose }: { person: MenuPerson; onClose: () => void }) {
  const remove = useRemoveFriend();
  const { data: me } = useMyProfile();
  const name = personName(person, me?.origin_server);
  return (
    <Modal
      isOpen
      onClose={onClose}
      size="sm"
      title={`Remove ${name}?`}
      description="You stop being in each other's friends list. Your conversation stays."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep
          </Button>
          <Button variant="destructive" loading={remove.isPending} onClick={() => remove.mutate(person.userId, { ...report("Couldn't remove them."), onSuccess: onClose })}>
            Remove friend
          </Button>
        </>
      }
    />
  );
}

export function BlockDialog({ person, onClose }: { person: MenuPerson; onClose: () => void }) {
  const block = useBlockUser();
  const { data: me } = useMyProfile();
  const { relation } = useRelation(person.userId);
  const name = personName(person, me?.origin_server);
  return (
    <Modal
      isOpen
      onClose={onClose}
      size="sm"
      title={`Block ${name}?`}
      description={BLOCK_MEANS}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" loading={block.isPending} onClick={() => block.mutate(person.userId, { ...report("Couldn't block them."), onSuccess: onClose })}>
            Block
          </Button>
        </>
      }
    >
      {relation === "friend" ? <p className="m-0 text-sm text-text-tertiary">You stay friends unless you also remove them.</p> : null}
    </Modal>
  );
}
