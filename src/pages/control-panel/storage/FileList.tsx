import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, File as FileIcon, FileText, Image, Lock, Music, Search, Video, X, type LucideIcon } from "lucide-react";
import { Button, Checkbox, cn, EmptyState, ErrorState, Input, LoadingState } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import { NoMatch } from "../../../components/ui/NoMatch";
import { Select } from "../../../components/ui/Select";
import { useStoredFiles } from "../../../features/storage/hooks";
import type { FileQuery, StoredFile, StoredSort, StoredState } from "../../../features/storage/types";
import { countFiles, fileTitle, usedIn } from "../../../features/storage/words";
import { displayName, formatBytes } from "../../../lib/files";
import { resolveAssetUrl } from "../../../services/authed";
import { classifyAuthError } from "../../../utils/authErrors";
import { DeleteFilesDialog, FileDialog } from "./FileDialogs";

const STATES: { value: StoredState | ""; label: string }[] = [
  { value: "", label: "Used or not" },
  { value: "used", label: "In use" },
  { value: "unused", label: "Not used" },
  { value: "loose", label: "Not attached" },
  { value: "new", label: "Just uploaded" },
];
const SORTS: { value: StoredSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "largest", label: "Largest first" },
  { value: "name", label: "By name" },
];

function iconFor(file: StoredFile): LucideIcon {
  if (file.type.startsWith("image/")) return Image;
  if (file.type.startsWith("video/")) return Video;
  if (file.type.startsWith("audio/")) return Music;
  return file.type.startsWith("text/") || file.type === "application/pdf" ? FileText : FileIcon;
}

/** A small picture of the file, or the icon for what it is. A big image shows its placeholder here, not itself. */
export function Thumb({ file, size = 44 }: { file: StoredFile; size?: number }) {
  const [failed, setFailed] = useState(false);
  const Icon = file.url === null ? Lock : iconFor(file);
  const src = file.type.startsWith("image/") ? resolveAssetUrl(file.size > 400_000 && file.preview_url ? file.preview_url : file.url) : undefined;
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center overflow-hidden rounded-sm bg-surface-tertiary text-text-muted" style={{ width: size, height: size }}>
      {src && !failed ? <img src={src} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)} className="size-full object-cover" /> : <Icon size={18} />}
    </span>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });

function Row({ file, picked, selectable, onPick, onOpen }: { file: StoredFile; picked: boolean; selectable: boolean; onPick: (on: boolean) => void; onOpen: () => void }) {
  const title = file.name === null ? fileTitle(file) : displayName(file.name);
  const idle = file.state === "unused" || file.state === "loose";
  return (
    <li className={cn("flex items-center gap-1 rounded-md pl-2.5 transition-colors duration-(--motion-fast)", picked ? "bg-surface-tertiary" : "hover:bg-surface-secondary")}>
      {selectable && (
        <span className="grid size-6 shrink-0 place-items-center" title={file.locked ? "In use as a picture. Change it there first." : undefined}>
          <Checkbox aria-label={`Select ${title}`} checked={picked} disabled={file.locked} onCheckedChange={(on) => onPick(on === true)} />
        </span>
      )}
      <Button
        variant="plain"
        type="button"
        onClick={onOpen}
        className="grid min-w-0 flex-1 cursor-pointer grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3.5 rounded-md border-0 bg-transparent px-2 py-2 text-left lg:grid-cols-[44px_minmax(0,1.5fr)_minmax(0,1fr)_76px_96px]"
      >
        <Thumb file={file} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className={cn("truncate text-sm font-semibold", file.name === null ? "text-text-tertiary" : "text-text")}>{title}</span>
          <span className={cn("truncate text-xs", idle ? "text-warning" : "text-text-tertiary")}>{usedIn(file)}</span>
        </span>
        <span className="flex min-w-0 items-center gap-2 text-sm text-text-tertiary max-lg:hidden">
          {file.uploader ? (
            <>
              <Avatar name={file.uploader.username} src={file.uploader.avatar_url} seed={file.uploader.user_id} size={20} />
              <span className="truncate">{file.uploader.username}</span>
            </>
          ) : (
            "Unknown"
          )}
        </span>
        <span className="text-right text-sm tabular-nums text-text-body">{formatBytes(file.size)}</span>
        <time dateTime={file.uploaded_at} className="text-right text-xs text-text-tertiary max-lg:hidden">
          {day(file.uploaded_at)}
        </time>
      </Button>
    </li>
  );
}

function Pages({ page, pages, onPage, busy }: { page: number; pages: number; onPage: (page: number) => void; busy: boolean }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-end gap-2 border-t border-border-secondary pt-3.5">
      <span aria-live="polite" className="mr-1 text-sm tabular-nums text-text-tertiary">
        Page {page.toLocaleString()} of {pages.toLocaleString()}
      </span>
      <Button size="icon-sm" variant="secondary" aria-label="Previous page" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)}>
        <ChevronLeft size={16} aria-hidden="true" />
      </Button>
      <Button size="icon-sm" variant="secondary" aria-label="Next page" disabled={page >= pages || busy} onClick={() => onPage(page + 1)}>
        <ChevronRight size={16} aria-hidden="true" />
      </Button>
    </nav>
  );
}

export interface FileListProps {
  query: FileQuery;
  /** Anything but `page` in the change goes back to the first page. */
  onQuery: (change: Partial<FileQuery>) => void;
  /** The person the list is narrowed to, by name. */
  uploaderName: string | null;
  mayDelete: boolean;
}

/** Every stored file, a page at a time, found by name, kind, use or uploader. */
export function FileList({ query, onQuery, uploaderName, mayDelete }: FileListProps) {
  const { data, isPending, isPlaceholderData, error, refetch } = useStoredFiles(query);
  const [text, setText] = useState(query.q);
  const [picked, setPicked] = useState<ReadonlyMap<string, StoredFile>>(new Map());
  const [open, setOpen] = useState<StoredFile | null>(null);
  const [deleting, setDeleting] = useState<StoredFile[] | null>(null);

  // Ask once typing pauses, not on every key.
  useEffect(() => {
    const next = text.trim();
    if (next === query.q) return;
    const timer = setTimeout(() => onQuery({ q: next }), 250);
    return () => clearTimeout(timer);
  }, [text, query.q, onQuery]);

  const filtered = query.q !== "" || query.kind !== "" || query.state !== "" || query.uploader !== "";
  const clearFilters = () => {
    setText("");
    onQuery({ q: "", kind: "", state: "", uploader: "" });
  };
  const pick = (file: StoredFile, on: boolean) =>
    setPicked((held) => {
      const next = new Map(held);
      if (on) next.set(file.id, file);
      else next.delete(file.id);
      return next;
    });

  const files = data?.files ?? [];
  const free = files.filter((f) => !f.locked);
  const allPicked = free.length > 0 && free.every((f) => picked.has(f.id));
  const pickedFiles = [...picked.values()];

  return (
    <section id="stored-files" aria-label="Files" className="scroll-mt-3 flex min-w-0 flex-col gap-4 rounded-lg bg-background-secondary p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
          <Input aria-label="Search files by name" placeholder="Search by name" value={text} onChange={(e) => setText(e.target.value)} className="h-10 pl-10" />
        </div>
        <Select label="Use" className="w-40" value={query.state} options={STATES} onChange={(state) => onQuery({ state: state as FileQuery["state"] })} />
        <Select label="Order" className="w-40" value={query.sort} options={SORTS} onChange={(sort) => onQuery({ sort: sort as StoredSort })} />
      </div>

      {data && (
        <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2 px-2.5">
          {mayDelete && free.length > 0 && (
            <span className="grid size-6 place-items-center">
              <Checkbox
                aria-label="Select every file on this page"
                checked={allPicked}
                onCheckedChange={(on) => free.forEach((f) => pick(f, on === true))}
              />
            </span>
          )}
          {picked.size > 0 ? (
            <>
              <span className="text-sm font-semibold text-text">
                {countFiles(picked.size)} selected, {formatBytes(pickedFiles.reduce((sum, f) => sum + f.size, 0))}
              </span>
              <span className="ml-auto flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setPicked(new Map())}>
                  Clear selection
                </Button>
                <Button size="sm" variant="danger" onClick={() => setDeleting(pickedFiles)}>
                  Delete…
                </Button>
              </span>
            </>
          ) : (
            <>
              <h2 className="m-0 text-sm font-semibold text-text">
                {countFiles(data.total)}
                <span className="font-normal text-text-tertiary">, {formatBytes(data.total_bytes)}</span>
              </h2>
              {uploaderName && (
                <Button size="sm" variant="secondary" className="h-7" aria-label={`Stop showing only ${uploaderName}'s files`} onClick={() => onQuery({ uploader: "" })}>
                  From {uploaderName}
                  <X size={14} aria-hidden="true" />
                </Button>
              )}
              {filtered && (
                <Button variant="link" className="text-sm" onClick={clearFilters}>
                  Show everything
                </Button>
              )}
            </>
          )}
        </div>
      )}

      {isPending ? (
        <LoadingState message="Loading the files…" shape="table" />
      ) : error && !data ? (
        <ErrorState title="Couldn't load the files" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
      ) : files.length === 0 ? (
        query.q ? (
          <div className="py-10">
            <NoMatch what="file" query={query.q} />
          </div>
        ) : (
          <EmptyState title={filtered ? "No files like that" : "Nothing uploaded yet"} description={filtered ? undefined : "Pictures and files people send show up here."} />
        )
      ) : (
        <ul aria-label="Stored files" aria-busy={isPlaceholderData} className={cn("m-0 flex list-none flex-col gap-0.5 p-0 transition-opacity", isPlaceholderData && "opacity-60")}>
          {files.map((file) => (
            <Row key={file.id} file={file} picked={picked.has(file.id)} selectable={mayDelete} onPick={(on) => pick(file, on)} onOpen={() => setOpen(file)} />
          ))}
        </ul>
      )}

      {data && <Pages page={data.page} pages={data.pages} busy={isPlaceholderData} onPage={(page) => onQuery({ page })} />}

      {open && !deleting && (
        <FileDialog
          file={open}
          mayDelete={mayDelete}
          onClose={() => setOpen(null)}
          onDelete={() => setDeleting([open])}
          onUploader={(id) => {
            setOpen(null);
            onQuery({ uploader: id });
          }}
        />
      )}
      {deleting && (
        <DeleteFilesDialog
          files={deleting}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setDeleting(null);
            setOpen(null);
            setPicked(new Map());
          }}
        />
      )}
    </section>
  );
}
