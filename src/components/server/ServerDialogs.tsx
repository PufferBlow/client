import { useState } from "react";
import { Button, Dialog, DialogContent, DialogTitle, Modal } from "@pufferblow/spines";
import { useServerInfo } from "../../features/server/hooks";
import { useServerAppearance } from "../../features/server/look";
import type { JoinMode } from "../../features/server/types";
import { ServerCard } from "./ServerCard";

const JOINING: Record<JoinMode, string> = {
  open: "Anyone can join.",
  invite: "New people need an invitation code.",
  request: "New people ask to join, and a moderator approves them.",
};

/** What this server is, for anyone on it. */
export function AboutServerDialog({ onClose, onCopyAddress }: { onClose: () => void; onCopyAddress: () => void }) {
  const { data: info } = useServerInfo();
  const { id, look, avatar, banner } = useServerAppearance();
  if (!info) return null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[420px] bg-surface-secondary p-0" aria-describedby={undefined}>
        <DialogTitle className="sr-only">About {info.server_name}</DialogTitle>
        <ServerCard
          className=""
          label={`About ${info.server_name}`}
          id={id}
          name={info.server_name}
          address={info.server_id}
          look={look}
          avatar={avatar}
          banner={banner}
          info={info}
          description={info.server_description}
          welcome={info.welcome_message}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-secondary px-4 py-3">
          <span className="text-xs text-text-tertiary">{JOINING[info.join_mode ?? "open"]}</span>
          <span className="ml-auto flex gap-2">
            <Button size="sm" variant="secondary" onClick={onCopyAddress}>
              Copy address
            </Button>
            <Button size="sm" onClick={onClose}>
              Close
            </Button>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Asked before giving up a server, since getting back in may need a code or a moderator. */
export function LeaveServerDialog({ name, joinMode, onLeave, onClose }: { name: string; joinMode?: JoinMode; onLeave: () => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Leave ${name}?`}
      description="It goes from your server list, and you stop getting its messages."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Stay
          </Button>
          <Button
            variant="destructive"
            loading={busy}
            onClick={() => {
              setBusy(true);
              void onLeave().finally(() => setBusy(false));
            }}
          >
            Leave server
          </Button>
        </>
      }
    >
      {joinMode && joinMode !== "open" ? (
        <p className="m-0 text-sm text-text-tertiary">{joinMode === "invite" ? "To come back you will need an invitation code." : "To come back a moderator will have to approve you again."}</p>
      ) : null}
    </Modal>
  );
}
