import { useState } from "react";
import { useChannelAdmin } from "../../features/channels/hooks";
import { canDeleteChannels } from "../../features/channels/permissions";
import { hasText, type Channel, type ChannelType } from "../../features/channels/types";
import { classifyAuthError } from "../../utils/authErrors";
import { Button, Modal } from "@pufferblow/spines";
import { useMyProfile } from "../../features/users/hooks";
import { ChannelSettings, type ChannelTemplate } from "./ChannelSettings";

export type ChannelDialog =
  | { kind: "create"; template?: ChannelTemplate }
  | { kind: "edit"; channel: Channel; focusPeople?: boolean }
  | { kind: "delete"; channel: Channel }
  | null;

interface Props {
  dialog: ChannelDialog;
  onClose: () => void;
  /** Called after a channel has been deleted, e.g. to leave it if it was open. */
  onDeleted?: (channel: Channel) => void;
  /** Called after a successful create/edit/delete with a short description, for a toast. */
  onDone?: (message: string) => void;
}

/** Only channels with messages are written with a #. */
const mark = (channel: Pick<Channel, "channel_type">) => (hasText(channel) ? "#" : "");

const LOSES: Record<ChannelType, string> = {
  text: "This removes the channel and its messages for everyone.",
  voice: "This removes the voice channel for everyone.",
  mixed: "This removes the channel, its call and its messages for everyone.",
};

const message = (err: unknown) => classifyAuthError(err, "Something went wrong. Try again.").message;

/**
 * Create, edit and delete-with-confirmation for channels. Shared by the control panel and the
 * sidebar menus so both go through the same requests and cache updates.
 */
export function ChannelDialogs(props: Props) {
  // Mounted only while a dialog is open, so each one starts with fresh mutation state (no stale errors).
  return props.dialog ? <ActiveDialog {...props} dialog={props.dialog} /> : null;
}

function ActiveDialog({ dialog, onClose, onDeleted, onDone }: Props & { dialog: NonNullable<ChannelDialog> }) {
  const { create, update, remove } = useChannelAdmin();
  const { data: me } = useMyProfile();
  /** Asked for from inside the settings. */
  const [deleting, setDeleting] = useState(false);

  if (dialog.kind === "create") {
    return (
      <ChannelSettings
        channel={null}
        template={dialog.template}
        busy={create.isPending}
        error={create.error ? message(create.error) : undefined}
        onClose={onClose}
        onCreate={(channel, people) =>
          create.mutate(
            { channel, people },
            {
              onSuccess: ({ peopleAdded }) => {
                onClose();
                const made = `Created ${mark(channel)}${channel.channel_name}.`;
                onDone?.(peopleAdded ? made : `${made} Not everyone could be added; check its settings.`);
              },
            },
          )
        }
        onSave={() => undefined}
      />
    );
  }

  if (dialog.kind === "edit" && !deleting) {
    const { channel } = dialog;
    return (
      <ChannelSettings
        channel={channel}
        focusPeople={dialog.focusPeople}
        busy={update.isPending}
        error={update.error ? message(update.error) : undefined}
        onClose={onClose}
        onCreate={() => undefined}
        onSave={(changes, people) =>
          update.mutate(
            { id: channel.channel_id, changes, people },
            {
              onSuccess: () => {
                onClose();
                onDone?.("Channel updated.");
              },
            },
          )
        }
        onDelete={canDeleteChannels(me) ? () => setDeleting(true) : undefined}
      />
    );
  }

  const { channel } = dialog;
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Delete ${mark(channel)}${channel.channel_name}?`}
      description={`${LOSES[channel.channel_type]} It can't be undone.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate(channel.channel_id, {
                onSuccess: () => {
                  onClose();
                  onDeleted?.(channel);
                  onDone?.(`Deleted ${mark(channel)}${channel.channel_name}.`);
                },
              })
            }
          >
            Delete channel
          </Button>
        </>
      }
    >
      {remove.error && (
        <p role="alert" className="m-0 text-sm text-error">
          {message(remove.error)}
        </p>
      )}
    </Modal>
  );
}
