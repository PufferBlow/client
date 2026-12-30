import { useState } from "react";
import { Button, Checkbox, cn, fishUrl, Input, Label, Modal } from "@pufferblow/spines";
import { FeedbackLine } from "../../../components/settings/SettingsParts";
import { useSave } from "../../../components/settings/useSave";
import { useStorageAdmin } from "../../../features/storage/hooks";
import { FILE_KINDS, type StorageOverview, type StoredKind } from "../../../features/storage/types";
import { countFiles, KIND, NEARLY_FULL } from "../../../features/storage/words";
import { formatBytes } from "../../../lib/files";
import { showToast } from "../../../lib/toast";

const GB = 1024 ** 3;

function LimitDialog({ space, onClose }: { space: StorageOverview; onClose: () => void }) {
  const { setLimit } = useStorageAdmin();
  const { run, loading, feedback } = useSave("");
  const now = Math.round((space.limit_bytes ?? 0) / GB);
  const [text, setText] = useState(String(now));
  const wanted = /^\d+$/.test(text.trim()) ? Number(text) : NaN;
  const tooSmall = wanted * GB < space.used_bytes;
  const valid = Number.isInteger(wanted) && wanted >= 1 && !tooSmall;
  // What is stored already is on the disk too, so only the rest of the limit has to fit.
  const outgrows = valid && space.disk_free_bytes !== null && wanted * GB - space.used_bytes > space.disk_free_bytes;

  const save = async () => {
    if (!valid || !(await run(() => setLimit.mutateAsync(wanted).then(() => undefined)))) return;
    onClose();
    showToast(`The server can now store up to ${wanted.toLocaleString()} GB.`);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Storage limit"
      description="Uploads are refused once the server holds this much. It applies from the next upload."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={loading} disabled={!valid || wanted === now} onClick={() => void save()}>
            Save limit
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Label className="flex flex-col gap-[7px] text-sm text-text-tertiary">
          Limit in GB
          <Input
            aria-label="Limit in GB"
            inputMode="numeric"
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            error={tooSmall ? `${formatBytes(space.used_bytes)} is stored already, so it has to be more than that.` : text.trim() !== "" && !(wanted >= 1) ? "Use a whole number above zero." : undefined}
          />
        </Label>
        {space.disk_free_bytes !== null && (
          <p className={outgrows ? "pb-warning m-0" : "pb-meta m-0"}>
            {outgrows ? `The disk has only ${formatBytes(space.disk_free_bytes)} free, so it would fill up before this limit does.` : `The disk has ${formatBytes(space.disk_free_bytes)} free.`}
          </p>
        )}
        <FeedbackLine feedback={feedback?.kind === "error" ? feedback : null} />
      </form>
    </Modal>
  );
}

export interface SpaceCardProps {
  space: StorageOverview;
  kind: StoredKind | "";
  onKind: (kind: StoredKind | "") => void;
  mayChangeLimit: boolean;
}

/** How full the server is, and with what. The legend doubles as the filter for the list below. */
export function SpaceCard({ space, kind, onKind, mayChangeLimit }: SpaceCardProps) {
  const [editing, setEditing] = useState(false);
  const limit = space.limit_bytes;
  const share = limit ? space.used_bytes / limit : null;
  const whole = Math.max(limit ?? 0, space.used_bytes, 1);
  const kinds = FILE_KINDS.map((id) => space.kinds.find((k) => k.kind === id) ?? { kind: id, files: 0, bytes: 0 });
  const nearly = share !== null && share >= NEARLY_FULL;
  const diskTight = space.disk_free_bytes !== null && space.disk_total_bytes !== null && space.disk_free_bytes < space.disk_total_bytes * (1 - NEARLY_FULL);

  return (
    <section aria-label="Space" className="flex flex-col gap-5 rounded-lg bg-background-secondary p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <h2 className="m-0 flex flex-wrap items-baseline gap-x-2 text-base font-normal text-text-tertiary">
            <span className="pb-data-figure">{formatBytes(space.used_bytes)}</span>
            {limit === null ? "stored" : `of ${formatBytes(limit)} used`}
          </h2>
          <p className="m-0 text-sm text-text-tertiary">
            {countFiles(space.files)}, kept {space.provider === "s3" ? `in the bucket ${space.location}` : "on the server's own disk"}
            {space.disk_free_bytes !== null && `, which has ${formatBytes(space.disk_free_bytes)} free`}.
          </p>
        </div>
        {limit !== null && mayChangeLimit && (
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            Change limit
          </Button>
        )}
      </div>

      <div role="img" aria-label={`${formatBytes(space.used_bytes)}${limit === null ? " stored" : ` of ${formatBytes(limit)} used`}`} className="flex h-4 overflow-hidden rounded-sm bg-surface-tertiary">
        {/* The filled part is never thinner than it takes to see; the shares inside it are always true to size. */}
        <span className={cn("flex h-full min-w-2", space.used_bytes / whole > 0.05 && "gap-0.5")} style={{ width: `${(space.used_bytes / whole) * 100}%` }}>
          {kinds
            .filter((k) => k.bytes > 0)
            .map((k) => (
              <span
                key={k.kind}
                title={`${KIND[k.kind].label}: ${formatBytes(k.bytes)}`}
                className="min-w-0 basis-0 transition-opacity duration-(--motion-fast)"
                style={{ flexGrow: k.bytes, background: KIND[k.kind].colour, opacity: kind && kind !== k.kind ? 0.3 : 1 }}
              />
            ))}
          {space.other_bytes > 0 && <span title={`Small previews: ${formatBytes(space.other_bytes)}`} className="min-w-0 basis-0 bg-text-muted" style={{ flexGrow: space.other_bytes }} />}
        </span>
      </div>

      {(nearly || diskTight) && (
        <p role="status" className="m-0 rounded-md bg-warning/10 px-3.5 py-2.5 text-sm text-text">
          {nearly
            ? "Nearly full. When it is, nobody can upload anything until files are deleted or the limit is raised."
            : "The disk itself is nearly full, so uploads may fail before the limit is reached."}
        </p>
      )}

      <div role="group" aria-label="Show one kind of file" className="-mx-2 grid gap-x-3 sm:grid-cols-2 xl:grid-cols-3">
        {kinds.map((k) => (
          <Button
            key={k.kind}
            variant="plain"
            type="button"
            aria-pressed={kind === k.kind}
            disabled={k.files === 0}
            onClick={() => onKind(kind === k.kind ? "" : k.kind)}
            className={`flex h-10 cursor-pointer items-center gap-2.5 rounded-md border-0 px-2 text-left text-sm text-text-body disabled:cursor-default disabled:text-text-muted ${kind === k.kind ? "bg-surface-tertiary" : "bg-transparent enabled:hover:bg-surface-secondary"}`}
          >
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: KIND[k.kind].colour, opacity: k.files === 0 ? 0.35 : 1 }} />
            <span className="min-w-0 flex-1 truncate">{KIND[k.kind].label}</span>
            <span className="tabular-nums text-text-tertiary">{k.files === 0 ? "None" : formatBytes(k.bytes)}</span>
          </Button>
        ))}
      </div>

      {editing && <LimitDialog space={space} onClose={() => setEditing(false)} />}
    </section>
  );
}

/** What nothing uses any more, and the button that clears it out. */
export function ClearOutCard({ space, mayClear, onReview }: { space: StorageOverview; mayClear: boolean; onReview: () => void }) {
  const [asking, setAsking] = useState(false);
  const nothing = space.unused.files === 0 && space.loose.files === 0;
  const main = space.unused.files > 0 ? space.unused : space.loose;
  return (
    <section aria-label="Clear out" className="flex items-start gap-4 rounded-lg bg-background-secondary p-5">
      <img src={nothing ? fishUrl("happy", "sage") : fishUrl("surprised", "brass")} alt="" width={56} height={56} draggable={false} className="size-14 shrink-0 select-none" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5">
        <h2 className="pb-title m-0 text-base">{nothing ? "Nothing to clear out" : `${formatBytes(main.bytes)} could go`}</h2>
        <p className="m-0 text-sm leading-normal text-text-tertiary">
          {nothing
            ? "Every file is in use somewhere, or arrived in the last day."
            : space.unused.files > 0
              ? `${countFiles(space.unused.files)} that nothing shows any more, like old profile pictures and files from deleted messages.`
              : `${countFiles(space.loose.files)} uploaded by a bot or in a direct message that is gone. Nothing here points to them.`}
        </p>
        {!nothing && (
          <div className="flex flex-wrap gap-2">
            {mayClear && (
              <Button size="sm" variant="secondary" onClick={() => setAsking(true)}>
                Clear out…
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={onReview}>
              Look through them
            </Button>
          </div>
        )}
      </div>
      {asking && <ClearOutDialog space={space} onClose={() => setAsking(false)} />}
    </section>
  );
}

function ClearOutDialog({ space, onClose }: { space: StorageOverview; onClose: () => void }) {
  const { clear } = useStorageAdmin();
  const { run, loading, feedback } = useSave("");
  const onlyLoose = space.unused.files === 0;
  const [loose, setLoose] = useState(onlyLoose);
  const files = space.unused.files + (loose ? space.loose.files : 0);
  const bytes = space.unused.bytes + (loose ? space.loose.bytes : 0);

  const confirm = async () => {
    let done = { deleted_count: 0, freed_bytes: 0 };
    if (!(await run(async () => void (done = await clear.mutateAsync(loose))))) return;
    onClose();
    showToast(done.deleted_count === 0 ? "There was nothing left to clear out." : `Cleared out ${countFiles(done.deleted_count)}, ${formatBytes(done.freed_bytes)} freed.`);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Delete ${countFiles(files)}?`}
      description={`This frees ${formatBytes(bytes)} and can't be undone. Files from the last day are left alone.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" loading={loading} disabled={files === 0} onClick={() => void confirm()}>
            Delete {countFiles(files)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {space.loose.files > 0 && !onlyLoose && (
          <Label className="flex cursor-pointer items-start gap-3 rounded-lg bg-surface-secondary p-3.5 text-sm text-text-body">
            <Checkbox className="mt-0.5" checked={loose} onCheckedChange={(on) => setLoose(on === true)} />
            <span className="flex flex-col gap-1">
              <span className="font-semibold text-text">
                Also {countFiles(space.loose.files)} not attached to anything ({formatBytes(space.loose.bytes)})
              </span>
              <span className="text-text-tertiary">Uploaded by a bot, or in a direct message that is gone.</span>
            </span>
          </Label>
        )}
        <p className="m-0 text-sm leading-normal text-text-tertiary">If someone pasted the address of one of these into a message, that link stops working. The server can't see those.</p>
        <FeedbackLine feedback={feedback?.kind === "error" ? feedback : null} />
      </div>
    </Modal>
  );
}
