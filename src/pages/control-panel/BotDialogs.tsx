import { useState, type FormEvent } from "react";
import { Check, Copy } from "lucide-react";
import { Button, Input, Label, Modal } from "@pufferblow/spines";
import { FeedbackLine, SwitchRow } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { BOT_SCOPES, useBotAdmin, type Bot, type BotCommand } from "../../features/admin/bots";
import { INSTALL_SDK, starterCode } from "../../features/bots/starter";
import { copyToClipboard } from "../../lib/clipboard";
import { requireSession } from "../../services/authed";

const heading = "m-0 text-sm font-semibold text-text";
const small = "m-0 text-sm text-text-tertiary";

function CopyButton({ text, label, onCopied }: { text: string; label: string; onCopied?: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!(await copyToClipboard(text))) return;
    setCopied(true);
    onCopied?.();
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <Button type="button" variant="secondary" size="sm" aria-label={copied ? undefined : label} onClick={() => void copy()}>
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

/** How a bot gets its commands, which only its program can give it. */
function StarterCode({ token, onCopied }: { token?: string; onCopied?: () => void }) {
  const { origin } = requireSession();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3 rounded-md bg-surface-secondary py-2 pl-4 pr-2">
        <code className="min-w-0 flex-1 select-all break-all font-mono text-xs text-text">{INSTALL_SDK}</code>
        <CopyButton text={INSTALL_SDK} label="Copy the install command" />
      </div>
      <div className="relative rounded-md bg-surface-secondary">
        <pre aria-label="Starter code" tabIndex={0} className="m-0 max-h-60 overflow-auto p-4 pr-24 font-mono text-xs leading-relaxed text-text">
          {starterCode(origin)}
        </pre>
        <span className="absolute right-2 top-2">
          <CopyButton text={starterCode(origin, token)} label={token ? "Copy the code with the token in it" : "Copy the code"} onCopied={onCopied} />
        </span>
      </div>
    </div>
  );
}

/** A token, this once. A stray press beside the dialog must not take the only copy with it. */
function TokenDialog({ title, token, starter = false, onClose }: { title: string; token: string; starter?: boolean; onClose: () => void }) {
  const [everCopied, setEverCopied] = useState(false);
  const [nudged, setNudged] = useState(false);
  const onCopied = () => setEverCopied(true);
  return (
    <Modal
      isOpen
      onClose={() => (everCopied ? onClose() : setNudged(true))}
      title={title}
      description="Copy its token now and give it to the program. It is not shown again. Anyone who has it can act as this bot."
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex items-center gap-3 rounded-md bg-surface-secondary py-2 pl-4 pr-2">
        <code className="min-w-0 flex-1 select-all break-all font-mono text-sm text-text">{token}</code>
        <CopyButton text={token} label="Copy the token" onCopied={onCopied} />
      </div>
      {nudged && !everCopied && (
        <p role="alert" className="m-0 mt-2 text-sm text-warning">
          Copy the token first. If you don't need it, press Done.
        </p>
      )}
      {starter && (
        <div className="mt-6 flex flex-col gap-2">
          <h3 className={heading}>Give it a command</h3>
          <p className={small}>Commands are written in the bot's program. This one adds /roll. Copying the code puts the token in it.</p>
          <StarterCode token={token} onCopied={onCopied} />
        </div>
      )}
    </Modal>
  );
}

function NameField({ value, onChange, autoFocus }: { value: string; onChange: (name: string) => void; autoFocus?: boolean }) {
  return (
    <Label className="flex flex-col gap-1.5 text-sm text-text-tertiary">
      Name
      <Input value={value} maxLength={64} autoFocus={autoFocus} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
    </Label>
  );
}

function Permissions({ value, onChange }: { value: readonly string[]; onChange: (scopes: string[]) => void }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className={heading}>Permissions</h3>
      {BOT_SCOPES.map(({ id, label, hint }) => (
        <SwitchRow key={id} label={label} hint={hint} checked={value.includes(id)} onChange={(on) => onChange(on ? [...value, id] : value.filter((s) => s !== id))} />
      ))}
    </section>
  );
}

export function NewBotDialog({ onClose }: { onClose: () => void }) {
  const { create } = useBotAdmin();
  const save = useSave("", "Couldn't make the bot. Try again.");
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["send_messages"]);
  const [token, setToken] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || save.loading) return;
    void save.run(async () => setToken(await create.mutateAsync({ name: name.trim(), scopes })));
  };

  if (token) return <TokenDialog title={`${name.trim()} is ready`} token={token} starter={scopes.includes("send_messages")} onClose={onClose} />;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="New bot"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-bot" loading={save.loading} disabled={!name.trim()}>
            Make bot
          </Button>
        </>
      }
    >
      <form id="new-bot" onSubmit={submit} className="flex flex-col gap-6">
        <NameField value={name} onChange={setName} autoFocus />
        <Permissions value={scopes} onChange={setScopes} />
        {save.feedback?.kind === "error" && <FeedbackLine feedback={save.feedback} />}
      </form>
    </Modal>
  );
}

/** "/roll sides": what someone types, with what may be left out in brackets. */
const usage = ({ name, options }: BotCommand) => [`/${name}`, ...options.map((o) => (o.required ? o.name : `[${o.name}]`))].join(" ");

/** One bot: its name, what it may do, which of its commands people can use, and a new token for it. */
export function BotDialog({ bot, onClose }: { bot: Bot; onClose: () => void }) {
  const { update, replaceToken } = useBotAdmin();
  const save = useSave("", "Couldn't save the bot. Try again.");
  const renewal = useSave("", "Couldn't make a new token. Try again.");
  const [name, setName] = useState(bot.name);
  const [scopes, setScopes] = useState<string[]>(bot.scopes);
  // Only what was switched here, so commands the bot brings while this is open are left as they are.
  const [switched, setSwitched] = useState<Record<string, boolean>>({});
  const [asking, setAsking] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  const commands = bot.commands ?? [];
  const maySend = scopes.includes("send_messages");
  const gainsSending = maySend && !bot.scopes.includes("send_messages");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || save.loading) return;
    const known = Object.fromEntries(Object.entries(switched).filter(([command]) => commands.some((c) => c.name === command)));
    void save.run(async () => void (await update.mutateAsync({ id: bot.bot_id, name: name.trim(), scopes, commands: known }))).then((ok) => ok && onClose());
  };

  if (token) return <TokenDialog title={`New token for ${bot.name}`} token={token} onClose={() => setToken(null)} />;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={bot.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="edit-bot" loading={save.loading} disabled={!name.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form id="edit-bot" onSubmit={submit} className="flex flex-col gap-6">
        <NameField value={name} onChange={setName} />
        <Permissions value={scopes} onChange={setScopes} />
        <section className="flex flex-col gap-3">
          <h3 className={heading}>Commands</h3>
          {!maySend ? (
            <p className={small}>A bot needs to be allowed to send messages before it can offer commands.</p>
          ) : gainsSending ? (
            <p className={small}>After saving, start the bot's program again so it can add its commands.</p>
          ) : commands.length > 0 ? (
            <>
              <p className={small}>The bot's program adds these when it starts. One you switch off stays off.</p>
              {commands.map((c) => (
                <SwitchRow key={c.name} label={usage(c)} hint={c.description || undefined} checked={switched[c.name] ?? c.enabled} onChange={(on) => setSwitched((all) => ({ ...all, [c.name]: on }))} />
              ))}
            </>
          ) : (
            <>
              <p className={small}>None yet. Commands are written in the bot's program and show up here once it runs. This one adds /roll.</p>
              <StarterCode />
            </>
          )}
        </section>
        <section className="flex flex-col gap-3">
          <h3 className={heading}>Token</h3>
          {asking ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className={`${small} min-w-0 flex-1`}>The token it has now stops working at once, and the bot goes offline until its program has the new one.</p>
              <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(false)}>
                Keep it
              </Button>
              <Button type="button" size="sm" variant="destructive" loading={renewal.loading} onClick={() => void renewal.run(async () => setToken(await replaceToken.mutateAsync(bot.bot_id)))}>
                Replace token
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <p className={`${small} min-w-0 flex-1`}>Lost it, or someone else saw it? Make a new one.</p>
              <Button type="button" size="sm" variant="secondary" onClick={() => setAsking(true)}>
                New token
              </Button>
            </div>
          )}
          {renewal.feedback?.kind === "error" && <FeedbackLine feedback={renewal.feedback} />}
        </section>
        {save.feedback?.kind === "error" && <FeedbackLine feedback={save.feedback} />}
      </form>
    </Modal>
  );
}
