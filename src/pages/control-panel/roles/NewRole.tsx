import { useState } from "react";
import { type BadgeTone, Button, Input, Label, RoleBadge, Toggle } from "@pufferblow/spines";
import { FeedbackLine } from "../../../components/settings/SettingsParts";
import { useSave } from "../../../components/settings/useSave";
import type { Role } from "../../../features/admin/api";
import { useRoleAdmin } from "../../../features/admin/hooks";
import { changeOf, shaped } from "./draft";
import { BackToRoles, BadgeColours, RolePreview } from "./parts";

interface Start {
  id: string;
  name: string;
  note: string;
  glyph: string;
  privileges: readonly string[];
}

const STARTS: readonly Start[] = [
  { id: "title", name: "Just a title", note: "A name and a badge, with nothing extra allowed.", glyph: "heart", privileges: [] },
  { id: "helper", name: "Helper", note: "Answers join requests, deletes messages and times people out.", glyph: "lifebuoy", privileges: ["manage_join_requests", "delete_messages", "mute_users"] },
  { id: "host", name: "Event host", note: "Makes channels, pins messages and uses @everyone.", glyph: "star", privileges: ["create_channels", "edit_channels", "moderate_content"] },
  { id: "artist", name: "Artist", note: "Looks after custom emoji and stickers.", glyph: "brush", privileges: ["manage_stickers"] },
];

export interface NewRoleProps {
  roles: readonly Role[];
  /** The privileges that can be handed out here by the person looking. */
  grantable: readonly string[];
  onBack: () => void;
  onCreated: (role: Role) => void;
}

/** A name, a colour and a starting point. Everything else is on the role's own page. */
export function NewRole({ roles, grantable, onBack, onCreated }: NewRoleProps) {
  const admin = useRoleAdmin();
  const { run, loading, feedback } = useSave("");
  const [name, setName] = useState("");
  const [tone, setTone] = useState<BadgeTone>("violet");
  const [startId, setStartId] = useState("title");

  const moderator = roles.find((r) => r.role_id === "moderator")?.privileges_ids;
  const starts = [
    ...STARTS,
    ...(moderator ? [{ id: "moderator", name: "Same as Moderator", note: "Everything your moderators can do today.", glyph: "shield", privileges: moderator }] : []),
    { id: "all", name: "Runs the server", note: "Every permission you can give.", glyph: "key", privileges: grantable },
  ].filter((s) => s.privileges.every((id) => grantable.includes(id)));
  const start = starts.find((s) => s.id === startId) ?? starts[0]!;
  const badgeFor = (s: Start) => shaped({ tier: "community", tone, glyph: s.glyph }, s.privileges);
  const unnamed = name.trim() === "";

  const create = async () => {
    let made: Role | null = null;
    const worked = await run(async () => {
      made = (await admin.create.mutateAsync(changeOf({ name, privileges: [...start.privileges], badge: badgeFor(start) }, null))).role;
    });
    if (worked && made) onCreated(made);
  };

  return (
    <form
      className="flex flex-col gap-7"
      onSubmit={(e) => {
        e.preventDefault();
        if (!unnamed && !loading) void create();
      }}
    >
      <BackToRoles onClick={onBack} />
      <header className="flex flex-col gap-1.5">
        <h1 className="pb-display m-0">New role</h1>
        <p className="m-0 text-sm text-text-tertiary">Name it and pick a starting point. You can change everything afterwards.</p>
      </header>

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-7">
          <Label className="flex flex-col gap-2.5 text-sm font-semibold text-text-body">
            Name
            <Input value={name} maxLength={40} placeholder="Event host" onChange={(e) => setName(e.target.value)} />
          </Label>
          <BadgeColours value={tone} onChange={setTone} />
        </div>
        <RolePreview name={name} badge={badgeFor(start)} />
      </div>

      <section aria-label="What should it start with?" className="flex flex-col gap-3.5">
        <h2 className="pb-title m-0">What should it start with?</h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">
          {starts.map((s) => (
            <Toggle
              key={s.id}
              type="button"
              aria-label={s.name}
              pressed={s.id === start.id}
              onPressedChange={() => setStartId(s.id)}
              className="flex min-h-[148px] cursor-pointer flex-col items-start justify-start gap-3 whitespace-normal rounded-lg border-2 border-transparent bg-background-secondary p-5 text-left transition-colors hover:bg-surface-secondary aria-pressed:border-text"
            >
              <RoleBadge badge={badgeFor(s)} size={32} />
              <span className="flex flex-col gap-1">
                <span className="text-base font-semibold text-text">{s.name}</span>
                <span className="text-sm font-normal text-text-tertiary">{s.note}</span>
              </span>
            </Toggle>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={loading} disabled={unnamed}>
          Create role
        </Button>
        <Button type="button" variant="ghost" onClick={onBack}>
          Cancel
        </Button>
        {unnamed ? <span className="text-sm text-text-tertiary">Give it a name first.</span> : <FeedbackLine feedback={feedback?.kind === "error" ? feedback : null} />}
      </div>
    </form>
  );
}
