import { useState, type FormEvent } from "react";
import { Check, Copy, Plus } from "lucide-react";
import { Button, ErrorState, Input, Label, LoadingState, Modal, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pufferblow/spines";
import { Paged } from "../../components/ui/Paged";
import { Panel, Tag } from "../../components/control-panel/Panel";
import { FeedbackLine, SwitchRow } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { BOT_SCOPES, useBotAdmin, useBots, type Bot, type BotScope } from "../../features/admin/bots";
import { copyToClipboard } from "../../lib/clipboard";
import { classifyAuthError } from "../../utils/authErrors";

const mayDo = (bot: Bot) => BOT_SCOPES.filter((s) => bot.scopes.includes(s.id)).map((s) => s.label).join(", ") || "Read public channels only";

/** The owner's bots: make one and get its token, see what each may do, and shut one out. */
export function BotsSection() {
  const { data: bots, isPending, error, refetch } = useBots();
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<Bot | null>(null);

  return (
    <Panel
      description="A bot signs in with its own token and acts for you: it can never do more than you can. Bots are written with the Python SDK, pypufferblow."
      action={
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus size={14} aria-hidden="true" />
          New bot
        </Button>
      }
    >
      {isPending ? (
        <LoadingState message="Loading bots…" shape="table" />
      ) : error || !bots ? (
        <ErrorState title="Couldn't load bots" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
      ) : bots.length === 0 ? (
        <p className="pb-meta m-0 text-sm">No bots yet.</p>
      ) : (
        <Paged label="Bot pages" items={bots}>
          {(rows) => (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Name</TableHead>
                  <TableHead scope="col">May</TableHead>
                  <TableHead scope="col">Made</TableHead>
                  <TableHead scope="col">State</TableHead>
                  <TableHead scope="col">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((bot) => (
                  <TableRow key={bot.bot_id}>
                    <TableCell className="font-semibold">{bot.name}</TableCell>
                    <TableCell className="text-text-tertiary">{mayDo(bot)}</TableCell>
                    <TableCell className="text-text-tertiary">{bot.created_at ? new Date(bot.created_at).toLocaleDateString([], { dateStyle: "medium" }) : ""}</TableCell>
                    <TableCell>{bot.revoked ? <Tag tone="red">Revoked</Tag> : <Tag tone={bot.enabled ? "green" : "neutral"}>{bot.enabled ? "Active" : "Off"}</Tag>}</TableCell>
                    <TableCell className="text-right">
                      {!bot.revoked && (
                        <Button size="sm" variant="secondary" aria-label={`Revoke ${bot.name}`} onClick={() => setRevoking(bot)}>
                          Revoke
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Paged>
      )}
      {creating && <NewBotDialog onClose={() => setCreating(false)} />}
      {revoking && <RevokeDialog bot={revoking} onClose={() => setRevoking(null)} />}
    </Panel>
  );
}

function NewBotDialog({ onClose }: { onClose: () => void }) {
  const { create } = useBotAdmin();
  const save = useSave("", "Couldn't make the bot. Try again.");
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<BotScope[]>(["send_messages"]);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [everCopied, setEverCopied] = useState(false);
  const [nudged, setNudged] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || save.loading) return;
    void save.run(async () => setToken(await create.mutateAsync({ name: name.trim(), scopes })));
  };
  const copy = async () => {
    if (!token || !(await copyToClipboard(token))) return;
    setCopied(true);
    setEverCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (token)
    return (
      <Modal
        isOpen
        // A stray press beside the dialog must not take the only copy of the token with it.
        onClose={() => (everCopied ? onClose() : setNudged(true))}
        title={`${name.trim()} is ready`}
        description="Copy its token now and give it to the program. It is not shown again. Anyone who has it can act as this bot."
        footer={<Button onClick={onClose}>Done</Button>}
      >
        <div className="flex items-center gap-3 rounded-md bg-surface-secondary py-2 pl-4 pr-2">
          <code className="min-w-0 flex-1 select-all break-all font-mono text-sm text-text">{token}</code>
          <Button variant="secondary" size="sm" onClick={() => void copy()}>
            {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        {nudged && !everCopied && (
          <p role="alert" className="m-0 mt-2 text-sm text-warning">
            Copy the token first. If you don't need it, press Done.
          </p>
        )}
      </Modal>
    );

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
      <form id="new-bot" onSubmit={submit} className="flex flex-col gap-4">
        <Label className="flex flex-col gap-1.5 text-sm text-text-tertiary">
          Name
          <Input value={name} maxLength={64} autoFocus autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </Label>
        {BOT_SCOPES.map(({ id, label, hint }) => (
          <SwitchRow key={id} label={label} hint={hint} checked={scopes.includes(id)} onChange={(on) => setScopes((all) => (on ? [...all, id] : all.filter((s) => s !== id)))} />
        ))}
        {save.feedback?.kind === "error" && <FeedbackLine feedback={save.feedback} />}
      </form>
    </Modal>
  );
}

function RevokeDialog({ bot, onClose }: { bot: Bot; onClose: () => void }) {
  const { revoke } = useBotAdmin();
  const save = useSave("", "Couldn't revoke the bot. Try again.");
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Revoke ${bot.name}?`}
      description="Its token stops working at once, and can't be brought back. What it wrote stays."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" loading={save.loading} onClick={() => void save.run(() => revoke.mutateAsync(bot.bot_id).then(() => undefined)).then((ok) => ok && onClose())}>
            Revoke
          </Button>
        </>
      }
    >
      {save.feedback?.kind === "error" && <FeedbackLine feedback={save.feedback} />}
    </Modal>
  );
}
