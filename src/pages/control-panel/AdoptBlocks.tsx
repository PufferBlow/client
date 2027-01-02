import { useState, type FormEvent } from "react";
import { Button, Checkbox, Input, Label, Modal } from "@pufferblow/spines";
import { FeedbackLine } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { Paged } from "../../components/ui/Paged";
import { blockReasonLabel, peerHost, type SharedBlock, usePeerAdmin } from "../../features/federation/peers";
import { ApiError } from "../../services/api";
import { classifyAuthError } from "../../utils/authErrors";

/** What the server takes in one go. */
const MAX_ADOPT = 500;

const instances = (count: number) => `${count} instance${count === 1 ? "" : "s"}`;

/** Why there is no list. The server's own wording for "not shown to you" is that it no longer exists. */
const whyNot = (error: unknown, host: string) =>
  error instanceof ApiError && error.status === 404 ? `${host} does not show you its block list.` : classifyAuthError(error, "Couldn't read that list. Try again.").message;

/**
 * Another instance's block list, to pick blocks from. Nothing is ticked to start with and nothing is
 * blocked until asked: the list is only that instance's opinion.
 */
export function AdoptBlocks({ blocked }: { blocked: ReadonlySet<string> }) {
  const { view, adopt } = usePeerAdmin();
  const [host, setHost] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const source = view.variables;
  const theirs = view.data ?? [];
  // Blocked here since it was ticked: nothing left to do for it.
  const chosen = theirs.filter((block) => picked.has(block.host) && !blocked.has(block.host));

  const look = (event: FormEvent) => {
    event.preventDefault();
    const value = peerHost(host);
    if (!value) return;
    setPicked(new Set());
    setDone(null);
    view.mutate(value);
  };

  const tick = (block: SharedBlock, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(block.host);
    else next.delete(block.host);
    setPicked(next);
  };

  const blockChosen = async () => {
    const { added, skipped } = await adopt.mutateAsync({
      source: source!,
      // A block needs a reason; the server notes where an "other" came from.
      blocks: chosen.map((block) => ({ host: block.host, reasons: block.reasons.length ? block.reasons : ["other"] })),
    });
    setPicked(new Set());
    setDone(`Blocked ${instances(added.length)}${skipped.length ? `, ${skipped.length} already blocked` : ""}.`);
  };

  return (
    <section aria-label="Another instance's list" className="flex min-w-0 flex-col gap-3 rounded-lg bg-background-secondary p-4">
      <span className="pb-section-label text-text-tertiary">Another instance&apos;s list</span>
      <form onSubmit={look} aria-label="View a block list" className="flex items-start gap-2">
        <Input aria-label="Instance whose list to view" placeholder="See whom another instance blocks, like mesh.garden" value={host} onChange={(e) => setHost(e.target.value)} className="h-10" />
        <Button type="submit" variant="secondary" loading={view.isPending} disabled={!host.trim()}>
          View
        </Button>
      </form>
      {view.isError && (
        <p role="alert" className="pb-error m-0">
          {whyNot(view.error, source!)}
        </p>
      )}
      {view.data && theirs.length === 0 && <p className="pb-meta m-0 text-sm">{source} blocks nobody.</p>}
      {theirs.length > 0 && (
        <>
          <Paged key={source} label="Their block list pages" items={theirs}>
            {(rows) => (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {rows.map((block) => {
                  const here = blocked.has(block.host);
                  return (
                    <li key={block.host}>
                      <Label className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-md px-2.5 hover:bg-surface-secondary">
                        <Checkbox aria-label={block.host} checked={here || picked.has(block.host)} disabled={here} onCheckedChange={(on) => tick(block, on === true)} />
                        <span className="flex min-w-0 flex-1 flex-col py-1.5">
                          <span className="truncate text-sm font-semibold">{block.host}</span>
                          <span className="truncate text-xs text-text-tertiary">{block.reasons.map(blockReasonLabel).join(", ") || "No reason given"}</span>
                        </span>
                        {here && <span className="pb-meta text-xs">Already blocked</span>}
                      </Label>
                    </li>
                  );
                })}
              </ul>
            )}
          </Paged>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="pb-meta text-xs">{chosen.length > MAX_ADOPT ? `At most ${MAX_ADOPT} at a time.` : `${chosen.length} ticked.`}</span>
            <Button variant="danger" disabled={chosen.length === 0 || chosen.length > MAX_ADOPT} onClick={() => setConfirming(true)}>
              Block ticked
            </Button>
          </div>
        </>
      )}
      {done && (
        <p role="status" className="m-0 text-sm text-text-body">
          {done}
        </p>
      )}
      {confirming && <ConfirmAdopt count={chosen.length} source={source!} onBlock={blockChosen} onClose={() => setConfirming(false)} />}
    </section>
  );
}

function ConfirmAdopt({ count, source, onBlock, onClose }: { count: number; source: string; onBlock: () => Promise<void>; onClose: () => void }) {
  const save = useSave("", "Couldn't block them. Try again.");
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Block ${instances(count)}?`}
      description={`They are blocked for the reasons ${source} gives. Members who came from them are cut off at once. Unblocking lets them back in.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" loading={save.loading} onClick={() => void save.run(onBlock).then((ok) => ok && onClose())}>
            Block
          </Button>
        </>
      }
    >
      {save.feedback?.kind === "error" && <FeedbackLine feedback={save.feedback} />}
    </Modal>
  );
}
