import { Volume2 } from "lucide-react";
import { Button, HostPill, lookOf } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import { PersonName } from "../../../components/people/PersonName";
import type { Friend } from "../../../features/friends/types";
import type { InVoice } from "../../../features/voice/useVoiceRoster";
import { useVoice } from "../../../features/voice/voiceContext";
import { elsewhere, personName } from "../../../lib/personName";
import { usePeople } from "./usePeople";

/** The voice rooms your friends are in right now, each with who is there and a way in. */
export function ActiveNow({ friends, voice }: { friends: Friend[]; voice: ReadonlyMap<string, InVoice> }) {
  const { profiles, home } = usePeople();
  const { requestJoin, channelId, status } = useVoice();
  const rooms = new Map<string, { name: string; friends: Friend[] }>();
  for (const f of friends) {
    const room = voice.get(f.userId);
    if (!room) continue;
    const entry = rooms.get(room.channelId) ?? { name: room.channelName, friends: [] };
    entry.friends.push(f);
    rooms.set(room.channelId, entry);
  }
  // With nobody in a room there is nothing to say, so the list gets the space.
  if (rooms.size === 0) return null;
  return (
    <aside aria-label="Active now" className="flex w-[290px] shrink-0 flex-col gap-3 overflow-y-auto rounded-lg bg-background-secondary px-3 py-[18px] max-xl:hidden">
      <h2 className="pb-title m-0 px-1">Active now</h2>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {[...rooms].map(([id, room]) => {
          const inside = channelId === id && status !== "idle" && status !== "failed";
          return (
            <li key={id} className="rounded-lg bg-surface-secondary p-3">
              <h3 className="m-0 flex items-center gap-2 text-sm font-semibold text-in-game">
                <Volume2 size={15} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">{room.name}</span>
              </h3>
              <ul className="m-0 mt-3 flex list-none flex-col gap-2.5 p-0">
                {room.friends.map((f) => {
                  const person = profiles.get(f.userId);
                  const host = elsewhere(f.host, home);
                  return (
                    <li key={f.userId} className="flex min-w-0 items-center gap-2.5">
                      <Avatar
                        name={personName(f, home)}
                        src={f.avatarUrl}
                        seed={f.userId}
                        size={32}
                        ringColor="var(--color-surface-secondary)"
                        frame={person && lookOf(person).ringSmall}
                        speaking={voice.get(f.userId)!.participant.isSpeaking}
                      />
                      <PersonName name={personName(f, home)} person={person} className="text-sm font-semibold" />
                      {host && <HostPill host={f.host} />}
                    </li>
                  );
                })}
              </ul>
              <Button variant="secondary" size="sm" className="mt-3.5 w-full bg-text/10 hover:bg-text/20" disabled={inside} onClick={() => requestJoin(id)}>
                {inside ? "You are here" : "Join voice"}
              </Button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
