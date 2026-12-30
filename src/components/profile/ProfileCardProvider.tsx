import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Popover, PopoverAnchor, PopoverContent } from "@pufferblow/spines";
import { peerHandle } from "../../features/dms/api";
import { useOpenDirectMessage } from "../../features/dms/hooks";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { ProfileCard } from "./ProfileCard";
import { ProfileCardContext, type CardAnchor, type ProfileCardControls } from "./profileCardContext";

/**
 * Lets any avatar or name open that person's card in a popover. One card at a time; it closes on
 * Escape, on a click elsewhere, and when you go to message them.
 */
export function ProfileCardProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<{ userId: string; anchor: CardAnchor } | null>(null);
  const open = useCallback((userId: string, anchor: CardAnchor) => setTarget({ userId, anchor }), []);
  const close = useCallback(() => setTarget(null), []);
  const controls = useMemo<ProfileCardControls>(() => ({ open, close }), [open, close]);

  return (
    <ProfileCardContext.Provider value={controls}>
      {children}
      {target && <CardPopover userId={target.userId} anchor={target.anchor} onClose={close} />}
    </ProfileCardContext.Provider>
  );
}

function CardPopover({ userId, anchor, onClose }: { userId: string; anchor: CardAnchor; onClose: () => void }) {
  const navigate = useNavigate();
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();
  const openDm = useOpenDirectMessage();
  const person = users?.find((u) => u.user_id === userId) ?? (me?.user_id === userId ? me : undefined);

  if (!person) return null;

  // Opening upward from something (the user card): the card sits on its bottom edge, however tall it turns out.
  const upward = anchor.bottom !== undefined;
  const isMe = me?.user_id === person.user_id;

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor asChild>
        <span aria-hidden="true" style={{ position: "fixed", left: anchor.x, top: anchor.bottom ?? anchor.y, width: 0, height: 0 }} />
      </PopoverAnchor>
      <PopoverContent
        key={`${userId}:${anchor.x},${anchor.y}`}
        aria-label={`${person.username}'s profile`}
        side={upward ? "top" : "bottom"}
        sideOffset={0}
        className="z-[70] max-h-(--radix-popover-content-available-height) rounded-none bg-transparent shadow-none"
      >
      <ProfileCard
        profile={person}
        size="compact"
        onMessage={
          isMe
            ? undefined
            : () => {
                openDm.mutate(peerHandle({ username: person.username, host: person.origin_server }, me?.origin_server), { onSuccess: onClose });
              }
        }
        onEdit={
          isMe
            ? () => {
                onClose();
                navigate("/settings");
              }
            : undefined
        }
      />
      </PopoverContent>
    </Popover>
  );
}
