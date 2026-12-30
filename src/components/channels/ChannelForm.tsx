import { Select } from "../ui/Select";
import { ChoiceRow } from "../ui/ChoiceRow";
import { useState, type FormEvent } from "react";
import { Button, Input, Modal, Checkbox, Label } from "@pufferblow/spines";
import type { NewChannel } from "../../features/channels/api";
import { useCategories } from "../../features/channels/categories";
import { TOPIC_MAX } from "../../features/channels/types";
import type { Channel, ChannelType } from "../../features/channels/types";

const TYPES: { value: ChannelType; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "voice", label: "Voice" },
  { value: "mixed", label: "Text + voice" },
];

interface Props {
  /** The channel being edited, or `null` to create a new one. */
  channel: Channel | null;
  /** Starting values for a new channel, e.g. when duplicating one. */
  template?: { name: string; type: ChannelType; isPrivate: boolean };
  busy: boolean;
  error?: string;
  onSubmit: (values: NewChannel) => void;
  onClose: () => void;
}

/** Create or edit a channel. Type is only chosen at creation; the server won't change it afterwards. */
export function ChannelForm({ channel, template, busy, error, onSubmit, onClose }: Props) {
  const [name, setName] = useState(channel?.channel_name ?? template?.name ?? "");
  const [type, setType] = useState<ChannelType>(channel?.channel_type ?? template?.type ?? "text");
  const [isPrivate, setIsPrivate] = useState(channel?.is_private ?? template?.isPrivate ?? false);
  const [topic, setTopic] = useState(channel?.topic ?? "");
  const [categoryId, setCategoryId] = useState(channel?.category_id ?? "");
  const [touched, setTouched] = useState(false);
  const { data: categories = [] } = useCategories();

  const trimmed = name.trim();
  const nameError = touched && !trimmed ? "Give the channel a name." : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!trimmed) return;
    onSubmit({ channel_name: trimmed, channel_type: type, is_private: isPrivate, topic: topic.trim(), category_id: categoryId || null });
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={channel ? "Edit channel" : "New channel"}
      description={channel ? "Rename it or change who can see it." : "Add a place for people to talk."}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Label className="flex flex-col gap-1.5">
          <span className="text-sm text-text-secondary">Name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} error={nameError} autoFocus aria-label="Channel name" placeholder="general" />
        </Label>

        <Label className="flex flex-col gap-1.5">
          <span className="flex justify-between text-sm text-text-secondary">
            Topic
            <span className="text-text-muted">
              {topic.length}/{TOPIC_MAX}
            </span>
          </span>
          <Input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={TOPIC_MAX} aria-label="Channel topic" placeholder="What is this channel for?" />
        </Label>

        {categories.length > 0 && (
          <Label className="flex flex-col gap-1.5">
            <span className="text-sm text-text-secondary">Category</span>
            <Select
              label="Channel category"
              className="h-11! w-full text-sm!"
              value={categoryId}
              onChange={setCategoryId}
              options={[{ value: "", label: "No category" }, ...categories.map((c) => ({ value: c.category_id, label: c.name }))]}
            />
          </Label>
        )}

        {channel ? (
          <p className="m-0 text-sm text-text-tertiary">
            This is a {TYPES.find((t) => t.value === channel.channel_type)?.label.toLowerCase()} channel. The type can't be changed later.
          </p>
        ) : (
          <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
            <legend className="mb-1.5 p-0 text-sm text-text-secondary">Type</legend>
            <ChoiceRow label="Type" value={type} onChange={setType} options={TYPES} />
          </fieldset>
        )}

        <Label className="flex items-start gap-3 text-sm">
          <Checkbox checked={isPrivate} onCheckedChange={(checked) => setIsPrivate(checked === true)} className="mt-0.5" />
          <span>
            Private channel
            <span className="block text-sm text-text-tertiary">Only people you add can see it.</span>
          </span>
        </Label>

        {error && (
          <p role="alert" className="m-0 text-sm text-error">
            {error}
          </p>
        )}

        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {channel ? "Save changes" : "Create channel"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
