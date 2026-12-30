import { useEffect, useState } from "react";
import { Lock, Mic, MicOff, Phone, PhoneOff, ShieldAlert, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router";
import { Button, Modal } from "@pufferblow/spines";
import { useCall } from "../../features/calls/callContext";
import { peerHandle } from "../../features/dms/api";
import { useConversations } from "../../features/dms/hooks";
import { useMyProfile } from "../../features/users/hooks";

function Timer({ since }: { since: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000));
  const minutes = Math.floor(seconds / 60);
  return <span role="timer" className="tabular-nums">{`${minutes}:${String(seconds % 60).padStart(2, "0")}`}</span>;
}

/** Calling, connecting, or how long it has been going. */
export function CallStatus() {
  const call = useCall();
  if (call.phase === "calling") return "Calling…";
  if (call.phase === "connecting") return "Connecting…";
  return <Timer since={call.connectedAt} />;
}

/** What protects the call, in a sentence and a mark. Never claims more than the checks established. */
export function Protection({ short = false }: { /** For the narrow places. */ short?: boolean }) {
  const call = useCall();
  const { encryption, route } = call;
  const [safetyOpen, setSafetyOpen] = useState(false);
  const what = short ? "Encrypted" : "End-to-end encrypted";
  if (encryption.status === "protected") {
    const verified = encryption.trust === "verified";
    const Icon = verified ? ShieldCheck : Lock;
    return (
      <>
      <Button variant="plain"
        type="button"
        onClick={() => setSafetyOpen(true)}
        className={`inline-flex min-w-0 items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs ${verified ? "text-success" : "text-text-tertiary"} hover:text-text`}
        aria-label={verified ? "End-to-end encrypted and verified. Show safety number" : "End-to-end encrypted, not verified yet. Show safety number"}
      >
        <Icon size={13} className="shrink-0" aria-hidden="true" />
        <span className="truncate">
          {what} · {verified ? "verified" : "not verified"}
          {route === "relay" && !short && " · via server"}
        </span>
      </Button>
      <Modal
        isOpen={safetyOpen}
        onClose={() => setSafetyOpen(false)}
        title="Safety number"
        description={`If ${call.peerName} reads you the same digits (in person, or over another app), nobody can be listening in between you.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSafetyOpen(false)}>
              Close
            </Button>
            {!verified && (
              <Button
                onClick={() => {
                  call.markVerified();
                  setSafetyOpen(false);
                }}
              >
                They match
              </Button>
            )}
          </>
        }
      >
          <p aria-label="Safety number" className="m-0 grid grid-cols-4 gap-x-4 gap-y-2 text-center font-mono text-base tabular-nums">
            {encryption.safetyNumber.split(" ").map((group, index) => (
              <span key={index}>{group}</span>
            ))}
          </p>
      </Modal>
      </>
    );
  }
  if (encryption.status === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-error-text">
        <ShieldAlert size={13} aria-hidden="true" /> Not protected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-text-tertiary">
      <Lock size={13} aria-hidden="true" /> Securing the call…
    </span>
  );
}

/** Mute (once there is someone to hear you) and hang up. `large` is for the call in its own conversation. */
export function CallButtons({ large = false }: { large?: boolean }) {
  const call = useCall();
  const size = large ? "size-12 rounded-full" : "size-8 rounded-md";
  const base = `${size} grid shrink-0 place-items-center border-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`;
  const icon = large ? 20 : 16;
  return (
    <div className={`flex shrink-0 items-center ${large ? "gap-3" : "gap-1"}`}>
      {call.phase === "connected" && (
        <Button
          variant="plain"
          type="button"
          className={`${base} ${call.muted ? "bg-error/14 text-error-text hover:bg-error/22" : large ? "bg-surface-secondary text-text hover:bg-surface-tertiary" : "bg-transparent text-text-tertiary hover:bg-active hover:text-text"}`}
          aria-label={call.muted ? "Unmute" : "Mute"}
          title={call.muted ? "Unmute" : "Mute"}
          aria-pressed={call.muted}
          onClick={call.toggleMute}
        >
          {call.muted ? <MicOff size={icon} /> : <Mic size={icon} />}
        </Button>
      )}
      <Button
        variant={large ? "destructive" : "plain"}
        size="none"
        type="button"
        className={large ? base : `${base} bg-transparent text-error-text hover:bg-error/14`}
        aria-label={call.phase === "calling" ? "Cancel call" : "Hang up"}
        title={call.phase === "calling" ? "Cancel call" : "Hang up"}
        onClick={() => void call.hangUp()}
      >
        <PhoneOff size={icon} />
      </Button>
    </div>
  );
}

/** The call in two lines, for when its conversation is not the one open. The name leads back to it. */
export function CallStrip() {
  const call = useCall();
  const navigate = useNavigate();
  const { data: conversations } = useConversations();
  const { data: me } = useMyProfile();
  const conversation = conversations?.find((c) => c.peerUserId === call.peerId);
  const connected = call.phase === "connected";
  const name = <span className="block truncate text-sm font-bold text-text">{call.peerName}</span>;

  return (
    <div role="status" aria-label={`Call with ${call.peerName}`} className="flex items-center gap-2.5 px-3 py-2.5">
      <Phone size={18} className={`shrink-0 ${connected ? "text-success" : "text-text-tertiary"}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 leading-tight">
        {conversation ? (
          <Button
            variant="plain"
            type="button"
            title={`Go to ${call.peerName}`}
            className="block max-w-full border-0 bg-transparent p-0 text-left hover:underline"
            onClick={() =>
              navigate(
                `/dashboard/dms/${encodeURIComponent(conversation.id)}?peer=${encodeURIComponent(peerHandle({ username: conversation.peerUsername, host: conversation.peerHost }, me?.origin_server))}`,
              )
            }
          >
            {name}
          </Button>
        ) : (
          name
        )}
        <div className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-text-tertiary">
          <CallStatus />
          {call.phase !== "calling" && <Protection short />}
        </div>
      </div>
      <CallButtons />
    </div>
  );
}
