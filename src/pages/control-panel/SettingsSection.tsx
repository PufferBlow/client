import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Panel } from "../../components/control-panel/Panel";
import { ServerCard } from "../../components/server/ServerCard";
import { ExtensionList } from "../../components/settings/ExtensionList";
import { FeedbackLine } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { Button, ErrorState, Input, LoadingState, RadioGroup, RadioGroupItem, Textarea, Label } from "@pufferblow/spines";
import { useServerSettingsAdmin } from "../../features/admin/hooks";
import type { ServerSettingsChange } from "../../features/admin/api";
import { useServerInfo } from "../../features/server/hooks";
import { serverIdentityId, serverPictures } from "../../features/server/look";
import type { JoinMode, ServerInfo } from "../../features/server/types";
import { serverLookOf } from "../../lib/serverLook";
import { classifyAuthError } from "../../utils/authErrors";

const NAME_MAX = 64;
const DESCRIPTION_MAX = 500;
const WELCOME_MAX = 500;

const textarea =
  "block w-full resize-none rounded-md border-0 bg-surface-secondary px-3.5 py-3 text-sm leading-normal text-text outline-none placeholder:text-text-muted focus:shadow-[0_0_0_2px_var(--color-background-secondary),0_0_0_4px_var(--color-text)]";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <Label className="flex flex-col gap-[7px] text-sm text-text-tertiary">
      {label}
      {children}
      {hint && <span className="text-xs text-text-muted">{hint}</span>}
    </Label>
  );
}

/** A whole number that may be left empty while typing; empty means "not set". */
const toNumber = (text: string): number | undefined => {
  const n = Number(text.trim());
  return text.trim() !== "" && Number.isInteger(n) && n > 0 ? n : undefined;
};

// ---- the server as members will see it

interface Draft {
  name: string;
  description: string;
  welcome: string;
}

/** The server's card with the words applied as they are typed. How it looks is chosen under Appearance. */
function Preview({ info, draft }: { info: ServerInfo; draft: Draft }) {
  const id = serverIdentityId(info);
  const pictures = serverPictures(info);
  return (
    <ServerCard
      label="Preview of the server"
      id={id}
      name={draft.name.trim() || info.server_name}
      address={id}
      look={serverLookOf(id, info.look)}
      avatar={pictures.avatar}
      banner={pictures.banner}
      info={info}
      description={draft.description.trim() || "No description yet."}
      welcome={draft.welcome.trim()}
    />
  );
}

const JOIN_CHOICES: { value: JoinMode; label: string; hint: string }[] = [
  { value: "open", label: "Open", hint: "Anyone can join." },
  { value: "invite", label: "Invite only", hint: "People need an invitation code." },
  { value: "request", label: "Request to join", hint: "People ask, and you or a moderator approve. A valid code skips the wait." },
];

function GeneralPanel({ info, draft, onDraft }: { info: ServerInfo; draft: Draft; onDraft: (change: Partial<Draft>) => void }) {
  const admin = useServerSettingsAdmin();
  const { run, loading, feedback } = useSave("Saved.");
  const [joinMode, setJoinMode] = useState<JoinMode>(info.join_mode ?? "open");

  const change: ServerSettingsChange = {
    ...(draft.name.trim() !== info.server_name ? { server_name: draft.name.trim() } : {}),
    ...(draft.description.trim() !== (info.server_description ?? "") ? { server_description: draft.description.trim() } : {}),
    ...(draft.welcome.trim() !== (info.welcome_message ?? "") ? { welcome_message: draft.welcome.trim() } : {}),
    ...(joinMode !== (info.join_mode ?? "open") ? { join_mode: joinMode } : {}),
  };
  const changed = Object.keys(change).length > 0 && draft.name.trim().length > 0;

  return (
    <Panel title="General" description="What members see when they find the server and when they join.">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => admin.update.mutateAsync(change).then(() => undefined));
        }}
      >
        <Field label="Server name">
          <Input aria-label="Server name" value={draft.name} maxLength={NAME_MAX} onChange={(e) => onDraft({ name: e.target.value })} />
        </Field>
        <Field label="Description" hint={`${draft.description.length}/${DESCRIPTION_MAX}`}>
          <Textarea variant="plain" aria-label="Description" value={draft.description} maxLength={DESCRIPTION_MAX} rows={3} onChange={(e) => onDraft({ description: e.target.value })} className={textarea} />
        </Field>
        <Field label="Welcome message" hint={`Shown to people who join. ${draft.welcome.length}/${WELCOME_MAX}`}>
          <Textarea variant="plain" aria-label="Welcome message" value={draft.welcome} maxLength={WELCOME_MAX} rows={3} onChange={(e) => onDraft({ welcome: e.target.value })} className={textarea} />
        </Field>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-1 p-0 text-sm text-text-secondary">Who can join</legend>
          <RadioGroup value={joinMode} onValueChange={(next) => setJoinMode(next as typeof joinMode)} className="flex flex-col gap-2">
          {JOIN_CHOICES.map(({ value, label, hint }) => (
            <Label
              key={value}
              className={["flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3", joinMode === value ? "border-primary/60 bg-primary/10" : "border-border hover:border-border-secondary"].join(" ")}
            >
              <RadioGroupItem value={value} className="mt-1" />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold">{label}</span>
                <span className="text-sm text-text-tertiary">{hint}</span>
              </span>
            </Label>
          ))}
          </RadioGroup>
          <p className="m-0 text-xs text-text-muted">This covers signing up here and joining with an account from another server. Codes and requests are under Community.</p>
        </fieldset>
        <div className="flex items-center gap-4">
          <Button type="submit" loading={loading} disabled={!changed}>
            Save
          </Button>
          <FeedbackLine feedback={feedback} />
        </div>
      </form>
    </Panel>
  );
}

// ---- limits and file types

type LimitKey = "max_message_length" | "max_image_size" | "max_video_size" | "max_audio_size" | "max_document_size" | "max_sticker_size" | "max_gif_size" | "max_total_attachment_size";

const LIMITS: ReadonlyArray<{ key: LimitKey; label: string; unit: string }> = [
  { key: "max_message_length", label: "Message length", unit: "characters" },
  { key: "max_image_size", label: "Image size", unit: "MB" },
  { key: "max_video_size", label: "Video size", unit: "MB" },
  { key: "max_audio_size", label: "Audio size", unit: "MB" },
  { key: "max_document_size", label: "Document size", unit: "MB, for documents and other files" },
  { key: "max_sticker_size", label: "Sticker size", unit: "MB" },
  { key: "max_gif_size", label: "GIF size", unit: "MB" },
  { key: "max_total_attachment_size", label: "All files of one message", unit: "MB together" },
];

/** What a limit is now. The server takes the one for documents as `max_document_size` and reports it as `max_file_size`. */
const limitOf = (info: ServerInfo, key: LimitKey) => (key === "max_document_size" ? info.max_file_size : info[key]);

function LimitsPanel({ info }: { info: ServerInfo }) {
  const admin = useServerSettingsAdmin();
  const { run, loading, feedback } = useSave("Limits saved.");
  // An older server doesn't say what it can't change.
  const limits = LIMITS.filter(({ key }) => limitOf(info, key) !== undefined);
  const initial = (key: LimitKey) => String(limitOf(info, key) ?? "");
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(limits.map((l) => [l.key, initial(l.key)])));

  const change: Record<string, number> = {};
  let invalid = false;
  for (const { key } of limits) {
    const text = values[key] ?? "";
    if (text === initial(key)) continue;
    const n = toNumber(text);
    if (n === undefined) invalid = true;
    else change[key] = n;
  }
  const changed = Object.keys(change).length > 0 && !invalid;

  return (
    <Panel title="Limits" description="How big a message or an upload may be. Whole numbers; sizes are in megabytes.">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => admin.update.mutateAsync(change as ServerSettingsChange).then(() => undefined));
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {limits.map(({ key, label, unit }) => (
            <Field key={key} label={label} hint={unit}>
              <Input
                aria-label={label}
                inputMode="numeric"
                value={values[key] ?? ""}
                error={toNumber(values[key] ?? "") === undefined && (values[key] ?? "") !== "" ? "Use a whole number above zero." : undefined}
                onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
              />
            </Field>
          ))}
        </div>
        <div className="flex items-center gap-4">
          <Button type="submit" loading={loading} disabled={!changed}>
            Save limits
          </Button>
          <FeedbackLine feedback={feedback} />
        </div>
      </form>
    </Panel>
  );
}

type FileTypeKey = "allowed_image_types" | "allowed_video_types" | "allowed_file_types" | "allowed_sticker_types" | "allowed_gif_types";

const FILE_TYPES: ReadonlyArray<{ key: FileTypeKey; label: string; hint: string; common: readonly string[] }> = [
  { key: "allowed_image_types", label: "Images", hint: "Pictures in chat, and the icons and banners people upload.", common: ["png", "jpg", "jpeg", "gif", "webp", "avif"] },
  { key: "allowed_video_types", label: "Videos", hint: "Clips people attach to a message.", common: ["mp4", "webm", "mov"] },
  { key: "allowed_file_types", label: "Documents and other files", hint: "Everything else people may attach.", common: ["pdf", "txt", "zip", "docx", "csv"] },
  { key: "allowed_sticker_types", label: "Stickers", hint: "Stickers and custom emoji. Animated ones need gif or webp.", common: ["png", "gif", "webp"] },
  { key: "allowed_gif_types", label: "GIFs", hint: "Animated pictures sent from the GIF tab.", common: ["gif", "webp"] },
];

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function FileTypesPanel({ info }: { info: ServerInfo }) {
  const admin = useServerSettingsAdmin();
  const { run, loading, feedback } = useSave("File types saved.");
  const initial = (key: FileTypeKey): string[] => [...(info[key] ?? [])];
  const [values, setValues] = useState<Record<FileTypeKey, string[]>>(() => Object.fromEntries(FILE_TYPES.map((t) => [t.key, initial(t.key)])) as Record<FileTypeKey, string[]>);

  const change: Partial<Record<FileTypeKey, string[]>> = {};
  for (const { key } of FILE_TYPES) if (!sameList(values[key], initial(key))) change[key] = values[key];
  const changed = Object.keys(change).length > 0;

  return (
    <Panel title="File types" description="Which kinds of file people may upload. Add a type with Enter or a comma, or take one of the common ones.">
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => admin.update.mutateAsync(change as ServerSettingsChange).then(() => undefined));
        }}
      >
        {FILE_TYPES.map(({ key, label, hint, common }) => (
          <ExtensionList key={key} label={label} hint={hint} suggestions={common} value={values[key]} onChange={(list) => setValues((v) => ({ ...v, [key]: list }))} />
        ))}
        <div className="flex items-center gap-4">
          <Button type="submit" loading={loading} disabled={!changed}>
            Save file types
          </Button>
          <FeedbackLine feedback={feedback} />
        </div>
      </form>
    </Panel>
  );
}

// ---- the screen

function Editor({ info }: { info: ServerInfo }) {
  const [draft, setDraft] = useState<Draft>(() => ({
    name: info.server_name,
    description: info.server_description ?? "",
    welcome: info.welcome_message ?? "",
  }));
  const update = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));

  return (
    <div className="grid flex-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4">
        <GeneralPanel info={info} draft={draft} onDraft={update} />
        <LimitsPanel info={info} />
        <FileTypesPanel info={info} />
      </div>
      <div className="flex flex-col gap-3 lg:sticky lg:top-0">
        <Preview info={info} draft={draft} />
        <p className="pb-meta m-0 px-1 text-xs">
          Members see this card under About this server. Its banner, icon and colours are under{" "}
          <Link to="/control-panel/appearance" className="text-text underline">
            Appearance
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

export function SettingsSection() {
  const { data, isPending, error, refetch } = useServerInfo();
  if (isPending) return <LoadingState message="Loading the settings…" shape="form" />;
  if (error || !data) return <ErrorState title="Couldn't load the settings" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />;
  // Keyed by what the server holds, so what it kept (a trimmed name, a refused value) is shown as it is.
  const held = JSON.stringify([
    data.server_name,
    data.server_description,
    data.welcome_message,
    data.is_private,
    data.max_message_length,
    data.max_image_size,
    data.max_video_size,
    data.max_audio_size,
    data.max_file_size,
    data.max_total_attachment_size,
    data.max_sticker_size,
    data.max_gif_size,
    data.allowed_image_types,
    data.allowed_video_types,
    data.allowed_file_types,
    data.allowed_sticker_types,
    data.allowed_gif_types,
  ]);
  return <Editor key={held} info={data} />;
}
