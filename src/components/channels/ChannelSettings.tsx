import { useId, useState, type FormEvent, type ReactNode } from "react";
import { bannerCss, Button, Dialog, DialogContent, DialogDescription, DialogTitle, Input, Label, RadioGroup, RadioGroupItem, Switch } from "@pufferblow/spines";
import type { ChannelChanges, NewChannel } from "../../features/channels/api";
import { useCategories } from "../../features/channels/categories";
import { useChannels, type PeopleChange } from "../../features/channels/hooks";
import { canManageChannelPeople, seesEveryChannel } from "../../features/channels/permissions";
import { describeWait, SLOW_MODE_CHOICES } from "../../features/channels/slowMode";
import { hasText, hasVoice, knowsRules, TOPIC_MAX, TYPE_LABEL, USER_LIMIT_MAX, type AudioQuality, type Channel, type ChannelType } from "../../features/channels/types";
import { useServerAppearance } from "../../features/server/look";
import { useMyProfile } from "../../features/users/hooks";
import { ChoiceRow } from "../ui/ChoiceRow";
import { Select } from "../ui/Select";
import { ChannelIcon } from "./ChannelIcon";
import { ChannelPeople } from "./ChannelPeople";

/** What a new channel starts with, e.g. when duplicating one. */
export type ChannelTemplate = Omit<Channel, "channel_id" | "created_at">;

const TYPES: { value: ChannelType; hint: string }[] = [
  { value: "text", hint: "Messages, pictures and files" },
  { value: "voice", hint: "A call people drop in and out of" },
  { value: "mixed", hint: "A chat with a call beside it" },
];

/** The art behind each type: dots like print for text, sound waves for voice, rays from the middle for both. */
const TYPE_ART = { text: "halftone", voice: "ripple", mixed: "burst" } as const;

const QUALITIES: { value: AudioQuality | ""; label: string; hint: string }[] = [
  { value: "", label: "Default", hint: "Follows the quality this server uses for every call." },
  { value: "low", label: "Low", hint: "Uses the least data. Good for slow connections." },
  { value: "balanced", label: "Balanced", hint: "Clear speech at a modest rate." },
  { value: "high", label: "High", hint: "The clearest sound, and the most data." },
];

interface Values {
  name: string;
  type: ChannelType;
  topic: string;
  categoryId: string;
  slowMode: number;
  outsideStickers: boolean;
  /** As typed: empty means no limit. */
  limit: string;
  quality: AudioQuality | "";
  isPrivate: boolean;
  people: string[];
}

const startFrom = (c: ChannelTemplate | null): Values => ({
  name: c?.channel_name ?? "",
  type: c?.channel_type ?? "text",
  topic: c?.topic ?? "",
  categoryId: c?.category_id ?? "",
  slowMode: c?.slow_mode_seconds ?? 0,
  outsideStickers: c?.outside_stickers ?? true,
  limit: c?.user_limit ? String(c.user_limit) : "",
  quality: c?.audio_quality ?? "",
  isPrivate: c?.is_private ?? false,
  people: c?.allowed_users ?? [],
});

/** The channel these values describe. Settings its type does not have are left out, whatever was typed before switching type. */
function toChannel(v: Values, rules: boolean, stickers: boolean): NewChannel {
  const kind = { channel_type: v.type };
  return {
    channel_name: v.name.trim(),
    channel_type: v.type,
    is_private: v.isPrivate,
    category_id: v.categoryId || null,
    ...(hasText(kind) && { topic: v.topic.trim() }),
    ...(rules && hasText(kind) && { slow_mode_seconds: v.slowMode }),
    ...(stickers && hasText(kind) && { outside_stickers: v.outsideStickers }),
    ...(rules && hasVoice(kind) && { user_limit: Number(v.limit) || 0, audio_quality: v.quality }),
  };
}

/** Only what differs, so an instance that lacks a setting never hears about it. */
function changesBetween(before: NewChannel, after: NewChannel): ChannelChanges {
  const { channel_type: _type, ...fields } = after;
  return Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== before[key as keyof NewChannel]));
}

interface Props {
  /** The channel being changed, or `null` to create one. */
  channel: Channel | null;
  template?: ChannelTemplate;
  /** Start in the search for people to add, for the menu's "Add people". */
  focusPeople?: boolean;
  busy: boolean;
  error?: string;
  onCreate: (channel: NewChannel, people: string[]) => void;
  onSave: (changes: ChannelChanges, people: PeopleChange) => void;
  onDelete?: () => void;
  onClose: () => void;
}

/**
 * A channel's settings, for a new one or one that exists. What it offers follows the type: slow mode where there are
 * messages, a people limit and sound quality where there is a call. The type is picked once, when creating.
 */
export function ChannelSettings({ channel, template, focusPeople = false, busy, error, onCreate, onSave, onDelete, onClose }: Props) {
  const [initial] = useState(() => startFrom(channel ?? template ?? null));
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState(false);
  const set = (patch: Partial<Values>) => setValues((v) => ({ ...v, ...patch }));

  const { data: categories = [] } = useCategories();
  const { data: channels } = useChannels();
  const { data: me } = useMyProfile();
  const { look } = useServerAppearance();
  const rules = knowsRules(channels);
  const stickers = channels?.some((c) => c.outside_stickers !== undefined) ?? false;
  const mayPickPeople = canManageChannelPeople(me);

  const kind = { channel_type: values.type };
  const name = values.name.trim();
  const nameError = touched && !name ? "Give the channel a name." : undefined;
  const limit = Number(values.limit);
  const limitError = values.limit !== "" && !(Number.isInteger(limit) && limit >= 1 && limit <= USER_LIMIT_MAX) ? `Use a number from 1 to ${USER_LIMIT_MAX}.` : undefined;

  const togglePrivate = (isPrivate: boolean) => {
    // Someone who only sees private channels they were added to would lock themselves out.
    const self = me && mayPickPeople && !seesEveryChannel(me) && !values.people.includes(me.user_id) ? [me.user_id] : [];
    set({ isPrivate, ...(isPrivate && self.length > 0 ? { people: [...values.people, ...self] } : {}) });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!name || (hasVoice(kind) && limitError)) return;
    const people = values.isPrivate && mayPickPeople ? values.people : [];
    if (!channel) return onCreate(toChannel(values, rules, stickers), people);
    const peopleChange =
      values.isPrivate && mayPickPeople
        ? { add: people.filter((id) => !initial.people.includes(id)), remove: initial.people.filter((id) => !people.includes(id)) }
        : { add: [], remove: [] };
    onSave(changesBetween(toChannel(initial, rules, stickers), toChannel(values, rules, stickers)), peopleChange);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-w-xl flex-col overflow-hidden p-0" onOpenAutoFocus={(e) => focusPeople && e.preventDefault()}>
        <header className="relative flex h-28 shrink-0 items-end gap-3 px-6 pb-4" style={{ background: `linear-gradient(transparent 10%, rgba(10,10,10,.82)), ${bannerCss(look.hex, TYPE_ART[values.type], "88% 40%")}` }}>
          <span className="grid size-11 shrink-0 place-items-center rounded-md" style={{ background: look.hex, color: "#0a0a0a" }}>
            <ChannelIcon type={values.type} isPrivate={values.isPrivate} size={22} />
          </span>
          <div className="min-w-0">
            <DialogTitle className="truncate text-xl text-white">{channel ? "Channel settings" : "New channel"}</DialogTitle>
            <DialogDescription className="mt-0.5 truncate text-[#dadada]">
              {channel ? `${channel.channel_name} · ${TYPE_LABEL[channel.channel_type]} channel. The type can't be changed.` : name || "Add a place for people to talk."}
            </DialogDescription>
          </div>
        </header>

        <form onSubmit={submit} noValidate className="flex min-h-0 flex-col">
          <div className="flex min-h-0 flex-col gap-7 overflow-y-auto px-6 py-6">
            {!channel && <TypePicker value={values.type} onChange={(type) => set({ type })} />}

            <div className="flex flex-col gap-4">
              <Field label="Name">
                <Input value={values.name} onChange={(e) => set({ name: e.target.value })} error={nameError} autoFocus={!focusPeople} aria-label="Channel name" placeholder={hasText(kind) ? "general" : "Lounge"} />
              </Field>
              {hasText(kind) && (
                <Field label="Topic" note={`${values.topic.length}/${TOPIC_MAX}`}>
                  <Input value={values.topic} onChange={(e) => set({ topic: e.target.value })} maxLength={TOPIC_MAX} aria-label="Channel topic" placeholder="What is this channel for?" />
                </Field>
              )}
              {categories.length > 0 && (
                <Field label="Category">
                  <Select
                    label="Channel category"
                    className="h-11! w-full text-sm!"
                    value={values.categoryId}
                    onChange={(categoryId) => set({ categoryId })}
                    options={[{ value: "", label: channel ? "No category" : "The usual one for its type" }, ...categories.map((c) => ({ value: c.category_id, label: c.name }))]}
                  />
                </Field>
              )}
            </div>

            {rules && hasText(kind) && (
              <Section title="Messages">
                <Field label="Slow mode" hint={values.slowMode > 0 ? `Each member can send one message every ${describeWait(values.slowMode)}. Moderators don't have to wait.` : "Members can send as often as they like."}>
                  <Select
                    label="Slow mode"
                    className="h-11! w-full text-sm!"
                    value={String(values.slowMode)}
                    onChange={(wait) => set({ slowMode: Number(wait) })}
                    options={[...new Set<number>([...SLOW_MODE_CHOICES, values.slowMode])].sort((a, b) => a - b).map((s) => ({ value: String(s), label: s === 0 ? "Off" : describeWait(s) }))}
                  />
                </Field>
                {stickers && (
                  <SwitchRow
                    label="Stickers from other servers"
                    hint={values.outsideStickers ? "Members can send stickers from other servers they are on." : "Only this server's own stickers can be sent here."}
                    checked={values.outsideStickers}
                    onChange={(outsideStickers) => set({ outsideStickers })}
                  />
                )}
              </Section>
            )}

            {rules && hasVoice(kind) && (
              <Section title="Call">
                <Field label="People limit" hint={limitError ? undefined : `Leave it empty for no limit. ${USER_LIMIT_MAX} is the most.`}>
                  <Input
                    inputMode="numeric"
                    value={values.limit}
                    onChange={(e) => set({ limit: e.target.value.replace(/\D/g, "").slice(0, 3) })}
                    error={limitError}
                    aria-label="People limit"
                    placeholder="No limit"
                  />
                </Field>
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm text-text-secondary">Sound quality</span>
                  <ChoiceRow label="Sound quality" value={values.quality} onChange={(quality) => set({ quality })} options={QUALITIES} />
                  <span className="text-sm text-text-tertiary">
                    {QUALITIES.find((q) => q.value === values.quality)?.hint}
                    {channel && values.quality !== initial.quality && " People already in the call get it when they next join."}
                  </span>
                </div>
              </Section>
            )}

            <Section title="Who can see it">
              <SwitchRow
                label="Private channel"
                hint={values.isPrivate ? "Only the people you add can see it." : "Everyone on the server can see it."}
                checked={values.isPrivate}
                onChange={togglePrivate}
              />
              {values.isPrivate && mayPickPeople && <ChannelPeople people={values.people} onChange={(people) => set({ people })} autoFocus={focusPeople} />}
            </Section>
          </div>

          <footer className="shrink-0 border-t border-border-secondary px-6 py-4">
            {error && (
              <p role="alert" className="m-0 mb-3 text-sm text-error">
                {error}
              </p>
            )}
            <div className="flex items-center gap-2">
              {onDelete && (
                <Button type="button" variant="danger" onClick={onDelete}>
                  Delete
                </Button>
              )}
              <Button type="button" variant="ghost" className="ml-auto" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                {channel ? "Save changes" : "Create channel"}
              </Button>
            </div>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 border-t border-border-secondary pt-6">
      <h3 id={id} className="m-0 text-base font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Field({ label, note, hint, children }: { label: string; note?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span aria-hidden="true" className="flex justify-between text-sm text-text-secondary">
        {label}
        {note && <span className="text-text-muted">{note}</span>}
      </span>
      {children}
      {hint && <span className="text-sm text-text-tertiary">{hint}</span>}
    </div>
  );
}

function SwitchRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <Label htmlFor={id} className="block cursor-pointer text-sm font-medium text-text">
          {label}
        </Label>
        <p id={`${id}-hint`} className="m-0 mt-0.5 text-sm text-text-tertiary">
          {hint}
        </p>
      </div>
      <Switch id={id} aria-describedby={`${id}-hint`} checked={checked} onCheckedChange={onChange} className="data-[state=unchecked]:bg-border" />
    </div>
  );
}

function TypePicker({ value, onChange }: { value: ChannelType; onChange: (type: ChannelType) => void }) {
  return (
    <RadioGroup aria-label="Channel type" value={value} onValueChange={(next) => onChange(next as ChannelType)} className="grid grid-cols-3 gap-2 max-sm:grid-cols-1">
      {TYPES.map((type) => (
        <Label
          key={type.value}
          className={[
            "flex cursor-pointer flex-col gap-1 rounded-md border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
            value === type.value ? "border-text-tertiary bg-active text-text" : "border-border text-text-secondary hover:border-border-secondary",
          ].join(" ")}
        >
          <RadioGroupItem value={type.value} aria-label={TYPE_LABEL[type.value]} className="sr-only" />
          <ChannelIcon type={type.value} size={18} />
          <span className="mt-1 text-sm font-semibold">{TYPE_LABEL[type.value]}</span>
          <span className="text-xs font-normal text-text-tertiary">{type.hint}</span>
        </Label>
      ))}
    </RadioGroup>
  );
}
