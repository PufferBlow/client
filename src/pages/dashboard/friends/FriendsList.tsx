import { useState } from "react";
import { MoreHorizontal, Phone, Search, UserPlus } from "lucide-react";
import { Button, Input } from "@pufferblow/spines";
import { PufferEmpty } from "../../../components/people/PufferEmpty";
import { under, usePersonMenu } from "../../../components/people/usePersonMenu";
import { NoMatch } from "../../../components/ui/NoMatch";
import { Select } from "../../../components/ui/Select";
import { isCallActive, useCall } from "../../../features/calls/callContext";
import { peerHandle } from "../../../features/dms/api";
import { useOpenDirectMessage } from "../../../features/dms/hooks";
import type { Friend } from "../../../features/friends/types";
import { lastSeen } from "../../../features/members/lastSeen";
import { isOnline, PRESENCE } from "../../../features/members/presence";
import type { InVoice } from "../../../features/voice/useVoiceRoster";
import { personName } from "../../../lib/personName";
import { showToast } from "../../../lib/toast";
import { classifyAuthError } from "../../../utils/authErrors";
import { circleButton, PeopleSection, PersonRow } from "./PersonRow";
import { usePeople } from "./usePeople";

interface FriendsListProps {
  friends: Friend[];
  onlineOnly: boolean;
  voice: ReadonlyMap<string, InVoice>;
  onShowAll: () => void;
  onAdd: () => void;
}

/** Your friends: who is here first, each with what they are up to. A click on someone opens your conversation. */
export function FriendsList({ friends, onlineOnly, voice, onShowAll, onAdd }: FriendsListProps) {
  const { profiles, home } = usePeople();
  const call = useCall();
  const openDm = useOpenDirectMessage();
  const menu = usePersonMenu();
  const [query, setQuery] = useState("");
  const [instance, setInstance] = useState("");

  if (friends.length === 0)
    return (
      <PufferEmpty
        face="happy"
        title="No friends yet"
        action={
          <Button onClick={onAdd}>
            <UserPlus size={16} aria-hidden="true" />
            Find people
          </Button>
        }
      >
        Add someone and they show up here, with a quick way to message or call them.
      </PufferEmpty>
    );

  const here = (f: Friend) => isOnline(f.status) || voice.has(f.userId);
  if (onlineOnly && !friends.some(here))
    return (
      <PufferEmpty
        face="sleepy"
        title="Nobody is online right now"
        action={
          <Button variant="secondary" onClick={onShowAll}>
            See all friends
          </Button>
        }
      >
        A message will be waiting for them when they are back.
      </PufferEmpty>
    );

  const hostOf = (f: Friend) => f.host || home || "";
  const hosts = [...new Set(friends.map(hostOf))].filter(Boolean).sort();
  const q = query.trim().replace(/^@/, "").toLowerCase();
  const shown = friends
    .filter((f) => (!instance || hostOf(f) === instance) && `${personName(f, home)}@${hostOf(f)}`.toLowerCase().includes(q))
    .sort((a, b) => personName(a, home).localeCompare(personName(b, home)));
  const online = shown.filter(here);
  const offline = onlineOnly ? [] : shown.filter((f) => !here(f));

  const row = (f: Friend) => {
    const room = voice.get(f.userId);
    const profile = profiles.get(f.userId);
    const name = personName(f, home);
    const open = (point: { x: number; y: number }) => menu.open({ person: f, ...point });
    return (
      <PersonRow
        key={f.userId}
        person={f}
        profile={profile}
        home={home}
        live={room !== undefined}
        subtitle={room ? `In voice · ${room.channelName}` : profile?.custom_status?.trim() || (profile ? lastSeen({ status: f.status, last_seen: profile.last_seen }) : PRESENCE[f.status].label)}
        busy={openDm.isPending}
        onMessage={() => openDm.mutate(peerHandle(f, home), { onError: (error) => showToast(classifyAuthError(error, `Couldn't open a conversation with ${name}.`).message, "error") })}
        onMenu={open}
      >
        <Button variant="plain" type="button" className={`${circleButton} max-sm:hidden`} aria-label={`Call ${name}`} title="Call" disabled={isCallActive(call)} onClick={() => void call.startCall({ userId: f.userId, name })}>
          <Phone size={16} aria-hidden="true" />
        </Button>
        <Button variant="plain" type="button" className={circleButton} aria-label={`More for ${name}`} title="More" aria-haspopup="menu" onClick={(e) => open(under(e.currentTarget))}>
          <MoreHorizontal size={17} aria-hidden="true" />
        </Button>
      </PersonRow>
    );
  };

  return (
    <>
      <div className="flex shrink-0 gap-2.5">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-md bg-background-secondary px-3.5 text-text-tertiary focus-within:outline-2 focus-within:outline-focus">
          <Search size={16} aria-hidden="true" className="shrink-0" />
          <Input
            variant="plain"
            type="search"
            aria-label="Search friends"
            placeholder="Search friends"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-text outline-none placeholder:text-text-muted"
          />
        </label>
        {hosts.length > 1 && (
          <Select label="Instance" className="h-10 max-w-[220px] text-sm" value={instance} onChange={setInstance} options={[{ value: "", label: "All servers" }, ...hosts.map((h) => ({ value: h, label: h }))]} />
        )}
      </div>
      {online.length > 0 && <PeopleSection title={`Online — ${online.length}`}>{online.map(row)}</PeopleSection>}
      {offline.length > 0 && <PeopleSection title={`Offline — ${offline.length}`}>{offline.map(row)}</PeopleSection>}
      {shown.length === 0 || (onlineOnly && online.length === 0) ? (
        q ? (
          <NoMatch what={onlineOnly ? "friend who is online" : "friend"} query={query.trim()} />
        ) : (
          <p className="m-auto text-sm text-text-muted">Nobody from {instance} is online.</p>
        )
      ) : null}
      {menu.node}
    </>
  );
}
