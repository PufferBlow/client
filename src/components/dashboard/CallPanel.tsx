import { MicOff } from "lucide-react";
import { isRunning, useCall } from "../../features/calls/callContext";
import { useCallPlace } from "../../features/calls/places";
import { useMyProfile } from "../../features/users/hooks";
import { Avatar } from "./Avatar";
import { CallButtons, CallStatus, Protection } from "./CallParts";

const GROUND = "var(--color-background)";

/** The call with the person this conversation is with, between the header and the messages. */
export function CallPanel({ peerId, peerAvatarUrl }: { peerId: string | undefined; peerAvatarUrl: string | null }) {
  const call = useCall();
  const { data: me } = useMyProfile();
  const here = peerId !== undefined && call.peerId === peerId && isRunning(call);
  useCallPlace("conversation", here);
  if (!here) return null;

  return (
    <div role="status" aria-label={`Call with ${call.peerName}`} className="flex shrink-0 flex-col items-center gap-4 border-b border-border-secondary bg-background px-4 py-6">
      <div className="flex items-center gap-5">
        {me && (
          <div className="relative">
            <Avatar name={me.username} src={me.avatar_url} seed={me.user_id} size={80} ringColor={GROUND} />
            {call.muted && (
              <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 grid size-7 place-items-center rounded-full bg-surface-tertiary text-error-text shadow-[0_0_0_3px_var(--color-background)]">
                <MicOff size={14} />
              </span>
            )}
          </div>
        )}
        {/* Faint until they are on the line. */}
        <div className={call.phase === "connected" ? "" : "animate-pulse opacity-60"}>
          <Avatar name={call.peerName} src={peerAvatarUrl} seed={call.peerId ?? call.peerName} size={80} ringColor={GROUND} />
        </div>
      </div>
      <div className="flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-text-secondary">
        <CallStatus />
        {call.phase !== "calling" && <Protection />}
      </div>
      <CallButtons large />
    </div>
  );
}
