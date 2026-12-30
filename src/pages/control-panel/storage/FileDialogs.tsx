import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { ChevronRight, Lock } from "lucide-react";
import { Button, Modal } from "@pufferblow/spines";
import { FeedbackLine } from "../../../components/settings/SettingsParts";
import { useSave } from "../../../components/settings/useSave";
import type { LinkedMessage } from "../../../features/messages/linkedMessage";
import { useStorageAdmin } from "../../../features/storage/hooks";
import type { Place, StoredFile } from "../../../features/storage/types";
import { countFiles, countMessages, fileTitle, placeName, STATE } from "../../../features/storage/words";
import { displayName, downloadFile, formatBytes } from "../../../lib/files";
import { showToast } from "../../../lib/toast";
import { resolveAssetUrl } from "../../../services/authed";
import { classifyAuthError } from "../../../utils/authErrors";

/** The server deletes at most this many at a time. */
const BATCH = 100;

const inMessages = (place: Place) => place.place === "channel" || place.place === "private_channel" || place.place === "direct_message";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-1.5 text-sm">
      <dt className="shrink-0 text-text-tertiary">{label}</dt>
      <dd className="m-0 min-w-0 break-words text-right text-text-body">{children}</dd>
    </div>
  );
}

function Preview({ file }: { file: StoredFile }) {
  const src = resolveAssetUrl(file.url);
  const frame = "grid max-h-72 min-h-28 place-items-center overflow-hidden rounded-lg bg-background";
  if (!src)
    return (
      <div className={`${frame} gap-2 p-6 text-center text-text-tertiary`}>
        <Lock size={20} aria-hidden="true" />
        <p className="m-0 max-w-64 text-sm">This was sent somewhere private, so its name and contents are not shown.</p>
      </div>
    );
  if (file.type.startsWith("image/"))
    return (
      <div className={frame}>
        <img src={src} alt="" className="max-h-72 max-w-full object-contain" />
      </div>
    );
  if (file.type.startsWith("video/"))
    return (
      <div className={frame}>
        <video src={src} controls preload="metadata" className="max-h-72 max-w-full" />
      </div>
    );
  if (file.type.startsWith("audio/")) return <audio src={src} controls preload="metadata" className="w-full" />;
  return null;
}

/** One file up close: what it is, who sent it and everywhere it is used. */
export function FileDialog({ file, mayDelete, onClose, onDelete, onUploader }: { file: StoredFile; mayDelete: boolean; onClose: () => void; onDelete: () => void; onUploader: (id: string) => void }) {
  const navigate = useNavigate();
  const title = file.name === null ? fileTitle(file) : displayName(file.name);
  const src = resolveAssetUrl(file.url);
  const download = async () => {
    try {
      await downloadFile(src!, title);
    } catch (error) {
      showToast(classifyAuthError(error, "Couldn't download that file. Try again.").message, "error");
    }
  };

  return (
    <Modal
      isOpen
      size="lg"
      onClose={onClose}
      title={title}
      footer={
        <>
          {src && (
            <Button variant="secondary" onClick={() => void download()}>
              Download
            </Button>
          )}
          {mayDelete && !file.locked && (
            <Button variant="danger" onClick={onDelete}>
              Delete…
            </Button>
          )}
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <Preview file={file} />
        <dl className="m-0">
          <Fact label="Size">{formatBytes(file.size)}</Fact>
          <Fact label="Type">{file.type}</Fact>
          <Fact label="Uploaded">{new Date(file.uploaded_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</Fact>
          <Fact label="By">
            {file.uploader ? (
              <Button variant="link" className="text-sm underline" title="Show everything they uploaded" onClick={() => onUploader(file.uploader!.user_id)}>
                {file.uploader.username}
              </Button>
            ) : (
              "Someone who is no longer here"
            )}
          </Fact>
        </dl>
        <section aria-label="Where it is used" className="flex flex-col gap-1.5">
          <h3 className="pb-section-label m-0">Where it is used</h3>
          {file.places.length === 0 ? (
            <p className="m-0 text-sm leading-normal text-text-tertiary">
              {file.state === "new"
                ? "Nowhere yet. It only just arrived, so it is not counted as unused until tomorrow."
                : file.state === "loose"
                  ? "Nowhere the server knows of. A bot uploaded it, or it was in a direct message that is gone."
                  : `${STATE.unused}. The message or picture it belonged to is gone.`}
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {file.places.map((place) => {
                const line = (
                  <>
                    <span className="min-w-0 flex-1 truncate font-semibold text-text">{placeName(place)}</span>
                    {inMessages(place) && <span className="text-text-tertiary">{countMessages(place.count)}</span>}
                  </>
                );
                const key = `${place.place}-${place.channel_id ?? ""}`;
                return (
                  <li key={key}>
                    {place.place === "channel" ? (
                      <Button
                        variant="plain"
                        type="button"
                        className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-surface-secondary px-3 text-left text-sm hover:bg-surface-tertiary"
                        onClick={() => void navigate(`/dashboard/channels/${place.channel_id}`, { state: { messageId: place.message_id! } satisfies LinkedMessage })}
                      >
                        {line}
                        <ChevronRight size={14} aria-hidden="true" className="text-text-muted" />
                      </Button>
                    ) : (
                      <span className="flex h-10 items-center gap-2.5 rounded-md bg-surface-secondary px-3 text-sm">{line}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {file.locked && mayDelete && <p className="pb-meta m-0 mt-1">It can't be deleted while it is in use there. Change the picture first.</p>}
        </section>
      </div>
    </Modal>
  );
}

/** The last question before files are gone, with what will notice. */
export function DeleteFilesDialog({ files, onClose, onDone }: { files: StoredFile[]; onClose: () => void; onDone: () => void }) {
  const { remove } = useStorageAdmin();
  const { run, loading, feedback } = useSave("");
  const only = files.length === 1 ? files[0]! : null;
  const inUse = files.filter((f) => f.places.length > 0).length;
  const bytes = files.reduce((sum, f) => sum + f.size, 0);
  const title = only ? (only.name === null ? "this file" : displayName(only.name)) : countFiles(files.length);

  const confirm = async () => {
    let freed = 0;
    let kept = 0;
    const worked = await run(async () => {
      for (let at = 0; at < files.length; at += BATCH) {
        const done = await remove.mutateAsync(files.slice(at, at + BATCH).map((f) => f.id));
        freed += done.freed_bytes;
        kept += done.kept.length;
      }
    });
    if (!worked) return;
    onDone();
    if (kept > 0) showToast(`${countFiles(kept)} kept: in use again since you looked. ${formatBytes(freed)} freed.`);
    else showToast(`${only ? "File deleted" : `${countFiles(files.length)} deleted`}, ${formatBytes(freed)} freed.`);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Delete ${title}?`}
      description={`This frees ${formatBytes(bytes)} and can't be undone.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" loading={loading} onClick={() => void confirm()}>
            Delete
          </Button>
        </>
      }
    >
      {(inUse > 0 || feedback) && (
        <div className="flex flex-col gap-3">
          {inUse > 0 && (
            <p className="m-0 rounded-md bg-warning/10 px-3.5 py-2.5 text-sm leading-normal text-text">
              {only ? "It is still in a message." : `${countFiles(inUse)} ${inUse === 1 ? "is" : "are"} still in messages.`} The messages stay, but the {inUse === 1 ? "file" : "files"} in them will not load.
            </p>
          )}
          <FeedbackLine feedback={feedback?.kind === "error" ? feedback : null} />
        </div>
      )}
    </Modal>
  );
}
