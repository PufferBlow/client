import { useState } from "react";
import { Plus } from "lucide-react";
import { Button, ErrorState, LoadingState, Modal, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pufferblow/spines";
import { Paged } from "../../components/ui/Paged";
import { Panel, Tag } from "../../components/control-panel/Panel";
import { FeedbackLine } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { BOT_SCOPES, useBotAdmin, useBots, type Bot } from "../../features/admin/bots";
import { classifyAuthError } from "../../utils/authErrors";
import { BotDialog, NewBotDialog } from "./BotDialogs";

const mayDo = (bot: Bot) => BOT_SCOPES.filter((s) => bot.scopes.includes(s.id)).map((s) => s.label).join(", ") || "Read public channels only";

const commandsOf = ({ commands = [] }: Bot) => {
  const off = commands.filter((c) => !c.enabled).length;
  return commands.length === 0 ? "None" : off > 0 ? `${commands.length}, ${off} off` : String(commands.length);
};

function BotState({ bot }: { bot: Bot }) {
  if (bot.revoked) return <Tag tone="red">Revoked</Tag>;
  if (bot.online === undefined) return <Tag tone={bot.enabled ? "green" : "neutral"}>{bot.enabled ? "Active" : "Off"}</Tag>;
  return <Tag tone={bot.online ? "green" : "neutral"}>{bot.online ? "Online" : "Offline"}</Tag>;
}

/** The owner's bots: make one and get its token, choose what each may do and offer, and shut one out. */
export function BotsSection() {
  const { data: bots, isPending, error, refetch } = useBots();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = bots?.find((b) => b.bot_id === openId && !b.revoked);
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
                  <TableHead scope="col">Commands</TableHead>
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
                    <TableCell className="text-text-tertiary">{commandsOf(bot)}</TableCell>
                    <TableCell className="text-text-tertiary">{bot.created_at ? new Date(bot.created_at).toLocaleDateString([], { dateStyle: "medium" }) : ""}</TableCell>
                    <TableCell>
                      <BotState bot={bot} />
                    </TableCell>
                    <TableCell className="text-right">
                      {!bot.revoked && (
                        <span className="flex justify-end gap-2">
                          {bot.commands && (
                            <Button size="sm" variant="secondary" aria-label={`Manage ${bot.name}`} onClick={() => setOpenId(bot.bot_id)}>
                              Manage
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" aria-label={`Revoke ${bot.name}`} onClick={() => setRevoking(bot)}>
                            Revoke
                          </Button>
                        </span>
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
      {open && <BotDialog bot={open} onClose={() => setOpenId(null)} />}
      {revoking && <RevokeDialog bot={revoking} onClose={() => setRevoking(null)} />}
    </Panel>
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
