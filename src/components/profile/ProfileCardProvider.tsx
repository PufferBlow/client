import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Dialog, DialogContent, DialogTitle, Popover, PopoverAnchor, PopoverContent } from "@pufferblow/spines";
import { peerHandle } from "../../features/dms/api";
import { useOpenDirectMessage } from "../../features/dms/hooks";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { personName } from "../../lib/personName";
import { FullProfile } from "./FullProfile";
import { ProfileCard } from "./ProfileCard";
import { ProfileCardContext, type CardAnchor, type ProfileCardControls } from "./profileCardContext";

/**
 * Lets any avatar or name open that person's card in a popover, and the card their full profile in a dialog.
 * One at a time; it closes on Escape, on a click elsewhere, and when you go to message them.
 */
export function ProfileCardProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<{ userId: string; anchor: CardAnchor; full?: boolean } | null>(null);
  const open = useCallback((userId: string, anchor: CardAnchor) => setTarget({ userId, anchor }), []);
  const openFull = useCallback((userId: string) => setTarget({ userId, anchor: { x: 0, y: 0 }, full: true }), []);
  const close = useCallback(() => setTarget(null), []);
  const expand = useCallback(() => setTarget((t) => t && { ...t, full: true }), []);
  const controls = useMemo<ProfileCardControls>(() => ({ open, openFull, close }), [open, openFull, close]);

  return (
    <ProfileCardContext.Provider value={controls}>
      {children}
      {target && <OpenProfile userId={target.userId} anchor={target.anchor} full={target.full ?? false} onExpand={expand} onClose={close} />}
    </ProfileCardContext.Provider>
  );
}

function OpenProfile({ userId, anchor, full, onExpand, onClose }: { userId: string; anchor: CardAnchor; full: boolean; onExpand: () => void; onClose: () => void }) {
  const navigate = useNavigate();
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();
  const openDm = useOpenDirectMessage();
  const person = users?.find((u) => u.user_id === userId) ?? (me?.user_id === userId ? me : undefined);

  if (!person) return null;
  const profile = { ...person, username: personName({ username: person.username, host: person.origin_server }, me?.origin_server) };

  const actions =
    me?.user_id === person.user_id
      ? {
          onEdit: () => {
            onClose();
            navigate("/settings/profile");
          },
        }
      : {
          onMessage: () => openDm.mutate(peerHandle({ username: person.username, host: person.origin_server }, me?.origin_server), { onSuccess: onClose }),
        };

  if (full) {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent plain overlayClassName="z-[70]" className="max-h-full w-full max-w-[640px] overflow-y-auto rounded-xl shadow-modal" aria-describedby={undefined}>
          <DialogTitle className="sr-only">{`${profile.username}'s full profile`}</DialogTitle>
          <FullProfile profile={profile} {...actions} />
        </DialogContent>
      </Dialog>
    );
  }

  // Opening upward from something (the user card): the card sits on its bottom edge, however tall it turns out.
  const upward = anchor.bottom !== undefined;

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor asChild>
        <span aria-hidden="true" style={{ position: "fixed", left: anchor.x, top: anchor.bottom ?? anchor.y, width: 0, height: 0 }} />
      </PopoverAnchor>
      <PopoverContent
        key={`${userId}:${anchor.x},${anchor.y}`}
        aria-label={`${profile.username}'s profile`}
        side={upward ? "top" : "bottom"}
        sideOffset={0}
        className="z-[70] max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-xl bg-transparent shadow-none"
      >
        <ProfileCard profile={profile} onExpand={onExpand} {...actions} />
      </PopoverContent>
    </Popover>
  );
}
