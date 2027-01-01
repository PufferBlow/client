import type { ReactNode } from "react";
import { AlertCircle, EyeOff, HeadphoneOff, Headphones, Loader2, Mic, MicOff, PhoneOff, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "@pufferblow/spines";
import type { OverlayCall, OverlayCommand, OverlayPerson, OverlayView } from "../../electron/overlay";
import { shortcutText } from "../../electron/shortcuts";
import { Avatar } from "../components/dashboard/Avatar";
import { shownPeople } from "./people";

/** A still ring: the pulsing one would keep the graphics card busy for as long as someone talks. */
const SPEAKING_RING = "0 0 0 2px var(--color-success)";

function Marks({ person }: { person: OverlayPerson }) {
  return (
    <>
      {person.muted && <MicOff size={13} aria-label="Muted" className="shrink-0 text-text-tertiary" />}
      {person.deafened && <HeadphoneOff size={13} aria-label="Deafened" className="shrink-0 text-text-tertiary" />}
    </>
  );
}

const face = (person: OverlayPerson) => (
  <Avatar name={person.name} seed={person.id} resolvedSrc={person.picture ?? undefined} size={24} frame={person.speaking ? SPEAKING_RING : undefined} />
);

const plate = "flex w-max max-w-56 items-center gap-2 rounded-full bg-background/80 py-1 pl-1 pr-3 text-sm";

function Notice({ call }: { call: OverlayCall }) {
  const failed = call.status === "failed";
  const Icon = failed ? AlertCircle : Loader2;
  return (
    <p role={failed ? "alert" : "status"} className={`${plate} m-0 pl-2 text-text`}>
      <Icon size={16} aria-hidden="true" className={`shrink-0 ${failed ? "text-error-text" : "text-text-tertiary"}`} />
      {failed ? "Voice disconnected" : "Connecting…"}
    </p>
  );
}

/** What is over the game the rest of the time: faces and names, and nothing to click. */
function Glance({ call, onlySpeaking, onRight }: Pick<OverlayView, "onlySpeaking" | "onRight"> & { call: OverlayCall }) {
  if (call.status !== "connected") return <Notice call={call} />;
  const people = shownPeople(call.people, onlySpeaking);
  const more = onlySpeaking ? 0 : call.people.length - people.length;
  return (
    <ul aria-label={`In ${call.channel}`} className={`m-0 flex list-none flex-col gap-1 p-0 ${onRight ? "items-end" : ""}`}>
      {people.map((person) => (
        <li key={person.id} data-speaking={person.speaking || undefined} className={`${plate} ${person.speaking ? "text-text" : "text-text-secondary"}`}>
          {face(person)}
          <span className="min-w-0 truncate">{person.name}</span>
          <Marks person={person} />
        </li>
      ))}
      {more > 0 && <li className={`${plate} pl-3 text-text-secondary`}>{more} more</li>}
    </ul>
  );
}

function Action({ label, pressed, danger, onClick, children }: { label: string; pressed?: boolean; danger?: boolean; onClick: () => void; children: ReactNode }) {
  const look = danger || pressed ? "bg-error/14 text-error-text hover:bg-error/22" : "bg-surface-secondary text-text hover:bg-surface-tertiary";
  return (
    <Button
      variant="plain"
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`flex h-14 flex-1 flex-col items-center justify-center gap-1 rounded-md border-0 text-xs font-medium focus-visible:outline-2 focus-visible:outline-focus ${look}`}
    >
      {children}
      {label}
    </Button>
  );
}

interface Props {
  view: OverlayView;
  platform: string;
  onRun: (command: OverlayCommand | "close" | "hide") => void;
}

/** The overlay with the mouse in it: everyone, the call's buttons, and a top edge to drag it by. */
function Controls({ call, shortcut, platform, onRun }: { call: OverlayCall; shortcut: string } & Omit<Props, "view">) {
  const failed = call.status === "failed";
  return (
    <section aria-label="Voice controls" className="w-72 overflow-hidden rounded-lg border border-border-secondary bg-surface text-text">
      <header className="flex h-11 cursor-move items-center gap-2 border-b border-border-secondary pl-3 pr-1.5 [-webkit-app-region:drag]">
        <Volume2 size={16} aria-hidden="true" className="shrink-0 text-text-tertiary" />
        <h1 className="m-0 min-w-0 flex-1 truncate font-sans text-sm font-bold">{call.channel}</h1>
        <Button
          variant="plain"
          type="button"
          aria-label="Hide the overlay"
          onClick={() => onRun("hide")}
          className="grid size-8 place-items-center rounded-md border-0 bg-transparent text-text-tertiary [-webkit-app-region:no-drag] hover:bg-active hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
        >
          <EyeOff size={16} />
        </Button>
      </header>
      {call.status === "connected" ? (
        <ul aria-label={`In ${call.channel}`} className="m-0 max-h-72 list-none overflow-y-auto px-3 py-2">
          {call.people.map((person) => (
            <li key={person.id} className="flex h-9 items-center gap-2.5 text-sm">
              {face(person)}
              <span className="min-w-0 flex-1 truncate">{person.name}</span>
              <Marks person={person} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="p-3">
          <Notice call={call} />
        </div>
      )}
      <div className="flex gap-2 px-3 pb-3">
        {failed ? (
          <Action label="Rejoin" onClick={() => onRun("rejoin")}>
            <RotateCcw size={18} aria-hidden="true" />
          </Action>
        ) : (
          <>
            <Action label={call.muted ? "Unmute" : "Mute"} pressed={call.muted} onClick={() => onRun("mute")}>
              {call.muted ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
            </Action>
            <Action label={call.deafened ? "Undeafen" : "Deafen"} pressed={call.deafened} onClick={() => onRun("deafen")}>
              {call.deafened ? <HeadphoneOff size={18} aria-hidden="true" /> : <Headphones size={18} aria-hidden="true" />}
            </Action>
          </>
        )}
        <Action label={failed ? "Dismiss" : "Leave"} danger={!failed} onClick={() => onRun("leave")}>
          <PhoneOff size={18} aria-hidden="true" />
        </Action>
      </div>
      <p className="m-0 border-t border-border-secondary px-3 py-2 text-xs text-text-tertiary">
        Drag the top to move it. {shortcut ? `${shortcutText(shortcut, platform)} or Esc` : "Esc"} goes back to your game.
      </p>
    </section>
  );
}

export function VoiceOverlay({ view, platform, onRun }: Props) {
  if (!view.call) return null;
  // Room for the ring around a face, which the window's edge would cut off.
  if (!view.controls) {
    return (
      <div className="p-0.5">
        <Glance call={view.call} onlySpeaking={view.onlySpeaking} onRight={view.onRight} />
      </div>
    );
  }
  return <Controls call={view.call} shortcut={view.shortcut} platform={platform} onRun={onRun} />;
}
