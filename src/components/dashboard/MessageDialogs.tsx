import { Select } from "../ui/Select";
import { useState, type FormEvent } from "react";
import type { Message } from "../../features/messages/types";
import { MessageQuote } from "./MessageQuote";
import { Button, Modal, Textarea, Label } from "@pufferblow/spines";

interface DeleteProps {
  message: Message;
  busy: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** Deleting is permanent, so it always asks first. */
export function DeleteMessageDialog({ message, busy, error, onConfirm, onClose }: DeleteProps) {
  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Delete message?"
      description="This removes it for everyone and can't be undone."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" loading={busy} onClick={onConfirm}>
            Delete
          </Button>
        </>
      }
    >
      <MessageQuote message={message} />
      {error && (
        <p role="alert" className="m-0 mt-2 text-sm text-error">
          {error}
        </p>
      )}
    </Modal>
  );
}

export const REPORT_CATEGORIES = [
  { value: "spam", label: "Spam" },
  { value: "harassment", label: "Harassment" },
  { value: "hate", label: "Hate speech" },
  { value: "violence", label: "Violence or threats" },
  { value: "other", label: "Something else" },
] as const;

interface ReportProps {
  message: Message;
  busy: boolean;
  error?: string;
  onSubmit: (category: string, description: string) => void;
  onClose: () => void;
}

export function ReportMessageDialog({ message, busy, error, onSubmit, onClose }: ReportProps) {
  const [category, setCategory] = useState<string>(REPORT_CATEGORIES[0].value);
  const [description, setDescription] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(category, description.trim());
  };

  return (
    <Modal isOpen onClose={onClose} title="Report message" description="Moderators will review it. The author isn't told who reported them.">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <MessageQuote message={message} />
        <Label className="flex flex-col gap-1.5">
          <span className="text-sm text-text-secondary">Reason</span>
          <Select label="Reason" className="h-10! w-full text-sm!" value={category} onChange={setCategory} options={REPORT_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} />
        </Label>
        <Label className="flex flex-col gap-1.5">
          <span className="text-sm text-text-secondary">Details (optional)</span>
          <Textarea variant="plain"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={500}
            rows={3}
            className="resize-none rounded-md border-0 bg-surface-secondary px-3 py-2 text-sm text-text outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
        </Label>
        {error && (
          <p role="alert" className="m-0 text-sm text-error">
            {error}
          </p>
        )}
        <div className="mt-1 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Send report
          </Button>
        </div>
      </form>
    </Modal>
  );
}
