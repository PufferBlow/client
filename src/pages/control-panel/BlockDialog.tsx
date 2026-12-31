import { useState } from "react";
import { Button, Checkbox, Label, Modal } from "@pufferblow/spines";
import { FeedbackLine, TextArea } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { BLOCK_NOTE_MAX, blockReasonLabel, type BlockWhy } from "../../features/federation/peers";

/** Asks before an instance is blocked, and why. The server refuses a block without a reason. */
export function BlockDialog({ title, reasons, onBlock, onClose }: { title: string; reasons: readonly string[]; onBlock: (why: BlockWhy) => Promise<unknown>; onClose: () => void }) {
  const save = useSave("", "Couldn't block it. Try again.");
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const noteNeeded = picked.includes("other");
  const ready = reasons.length === 0 || (picked.length > 0 && (!noteNeeded || note.trim() !== ""));

  const block = () =>
    void save
      .run(async () => {
        await onBlock(reasons.length === 0 ? { reasons: [] } : { reasons: picked, ...(note.trim() ? { note: note.trim() } : {}) });
      })
      .then((ok) => ok && onClose());

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={title}
      description="Nothing is sent or taken in any more, and members who came from there are cut off at once. Unblocking lets them back in."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={!ready} loading={save.loading} onClick={block}>
            Block
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {reasons.length > 0 && (
          <>
            <fieldset className="m-0 grid gap-x-4 gap-y-2.5 border-0 p-0 sm:grid-cols-2">
              <legend className="mb-2.5 p-0 text-sm text-text-tertiary">Why? Pick at least one.</legend>
              {reasons.map((reason) => (
                <Label key={reason} className="flex cursor-pointer items-center gap-2.5 text-sm text-text">
                  <Checkbox checked={picked.includes(reason)} onCheckedChange={(on) => setPicked((all) => (on === true ? [...all, reason] : all.filter((r) => r !== reason)))} />
                  {blockReasonLabel(reason)}
                </Label>
              ))}
            </fieldset>
            <TextArea label={noteNeeded ? "Note, only for you: say what else it is" : "Note, only for you (optional)"} value={note} onChange={setNote} maxLength={BLOCK_NOTE_MAX} />
          </>
        )}
        {save.feedback?.kind === "error" && <FeedbackLine feedback={save.feedback} />}
      </div>
    </Modal>
  );
}
