import { Phone, PhoneOff, ShieldAlert } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { useCall } from "../../features/calls/callContext";
import { useCallShownIn } from "../../features/calls/places";
import { Avatar } from "./Avatar";
import { CallStrip } from "./CallParts";

const answer = "grid size-14 place-items-center rounded-full border-0 transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * What a call has to say wherever you are in the app: it rings, asks before trusting a key it has not seen, and says
 * why it failed. A running call shows here only where neither its conversation nor the user card is on screen.
 */
export function CallOverlay() {
  const call = useCall();
  const inConversation = useCallShownIn("conversation");
  const inDock = useCallShownIn("dock");
  const shownElsewhere = inConversation || inDock;

  if (call.phase === "ended" && !call.error) return null;

  const card = "fixed left-1/2 top-3 z-40 w-[min(380px,calc(100vw-1.5rem))] -translate-x-1/2 rounded-2xl bg-surface-tertiary shadow-modal";
  const person = (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={call.peerName} seed={call.peerId ?? call.peerName} size={44} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-bold">{call.peerName}</div>
      </div>
    </div>
  );

  if (call.phase === "failed" || call.phase === "ended") {
    return (
      <div role="alert" className={`${card} p-4`}>
        <div className="flex items-center gap-3">
          <ShieldAlert size={18} className="shrink-0 text-error" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-sm leading-snug">{call.error}</span>
          <Button size="sm" variant="secondary" onClick={call.dismiss}>
            Dismiss
          </Button>
        </div>
      </div>
    );
  }

  if (call.encryption.status === "key_changed") {
    return (
      <div role="alertdialog" aria-label="Security key changed" className={`${card} p-4`}>
        {person}
        <p className="mb-3 mt-3 text-sm leading-snug text-text-body">
          {call.peerName}'s security key is not the one you have seen before. It may be a new device of theirs, or someone sitting between you. Compare safety numbers with them
          before you carry on.
        </p>
        <div className="flex gap-2">
          <Button variant="danger" className="flex-1" onClick={() => call.resolveKeyChange(false)}>
            End call
          </Button>
          <Button variant="secondary" className="flex-1" onClick={() => call.resolveKeyChange(true)}>
            Trust new key
          </Button>
        </div>
      </div>
    );
  }

  if (call.phase === "incoming") {
    return (
      <div
        role="alertdialog"
        aria-label={`Incoming call from ${call.peerName}`}
        className="fixed left-1/2 top-[18vh] z-40 flex w-[min(300px,calc(100vw-1.5rem))] -translate-x-1/2 flex-col items-center rounded-2xl bg-surface-tertiary px-6 pb-6 pt-8 text-center shadow-modal"
      >
        <Avatar name={call.peerName} seed={call.peerId ?? call.peerName} size={88} ringColor="var(--color-surface-tertiary)" />
        <div className="mt-4 max-w-full truncate text-xl font-semibold">{call.peerName}</div>
        <div className="mt-1 text-sm text-text-tertiary">Incoming call, end-to-end encrypted</div>
        <div className="mt-6 flex gap-10">
          <div className="flex flex-col items-center gap-2 text-xs text-text-secondary">
            <Button variant="plain" type="button" aria-label="Decline" className={`${answer} bg-[color-mix(in_srgb,var(--color-error)_80%,black)] text-on-error`} onClick={() => void call.decline()}>
              <PhoneOff size={22} aria-hidden="true" />
            </Button>
            <span aria-hidden="true">Decline</span>
          </div>
          <div className="flex flex-col items-center gap-2 text-xs text-text-secondary">
            <Button variant="plain" type="button" aria-label="Accept" className={`${answer} bg-success text-on-success`} onClick={() => void call.accept()}>
              <Phone size={22} aria-hidden="true" />
            </Button>
            <span aria-hidden="true">Accept</span>
          </div>
        </div>
      </div>
    );
  }

  if (shownElsewhere) return null;
  return (
    // Out of the way of the page's title and, in the control panel, of its long menu.
    <div className="fixed bottom-5 right-5 z-40 w-[min(320px,calc(100vw-1.5rem))] rounded-xl bg-surface-tertiary shadow-modal">
      <CallStrip />
    </div>
  );
}
