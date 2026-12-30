import { useCallback, useState } from "react";
import { Button, ErrorState, LoadingState } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";
import { useStorageOverview } from "../../../features/storage/hooks";
import type { FileQuery, StorageOverview } from "../../../features/storage/types";
import { countFiles } from "../../../features/storage/words";
import { useMyProfile } from "../../../features/users/hooks";
import { isServerOwner } from "../../../features/users/roles";
import { formatBytes } from "../../../lib/files";
import { ApiError } from "../../../services/api";
import { classifyAuthError } from "../../../utils/authErrors";
import { FileList } from "./FileList";
import { ClearOutCard, SpaceCard } from "./SpaceCard";

const EVERYTHING: FileQuery = { q: "", kind: "", state: "", uploader: "", sort: "newest", page: 1 };

/** Who takes the most room; picking one shows their files. */
function PeopleCard({ people, picked, onPick }: { people: StorageOverview["people"]; picked: string; onPick: (id: string) => void }) {
  if (people.length === 0) return null;
  return (
    <section aria-label="Who stores the most" className="flex flex-col gap-2 rounded-lg bg-background-secondary p-5">
      <h2 className="pb-section-label m-0">Who stores the most</h2>
      <ul className="-mx-2 my-0 flex list-none flex-col p-0">
        {people.map((person) => (
          <li key={person.user_id}>
            <Button
              variant="plain"
              type="button"
              aria-pressed={picked === person.user_id}
              title={countFiles(person.files)}
              onClick={() => onPick(picked === person.user_id ? "" : person.user_id)}
              className={`flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-md border-0 px-2 text-left text-sm text-text-body ${picked === person.user_id ? "bg-surface-tertiary" : "bg-transparent hover:bg-surface-secondary"}`}
            >
              <Avatar name={person.username} src={person.avatar_url} seed={person.user_id} size={24} />
              <span className="min-w-0 flex-1 truncate">{person.username}</span>
              <span className="tabular-nums text-text-tertiary">{formatBytes(person.bytes)}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Storage: how full the server is, what can go, and every file in it. */
export function StorageSection() {
  const { data: me } = useMyProfile();
  const { data: space, isPending, error, refetch } = useStorageOverview();
  const [query, setQuery] = useState<FileQuery>(EVERYTHING);
  const change = useCallback((next: Partial<FileQuery>) => setQuery((held) => ({ ...held, page: 1, ...next })), []);

  if (isPending) return <LoadingState message="Adding up the files…" shape="cards" />;
  if (error || !space) {
    const outdated = error instanceof ApiError && error.status === 404;
    return outdated ? (
      <ErrorState title="This server is too old for this screen" message="Update the server to see and manage what it stores." />
    ) : (
      <ErrorState title="Couldn't load the storage" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
    );
  }

  const may = (privilege: string) => isServerOwner(me) || !!me?.resolved_privileges?.includes(privilege);
  const uploader = space.people.find((p) => p.user_id === query.uploader);

  return (
    <div className="flex flex-1 flex-col gap-3">
      <SpaceCard space={space} kind={query.kind} onKind={(kind) => change({ kind })} mayChangeLimit={may("manage_server_settings")} />
      <div className="grid gap-3 lg:grid-cols-2">
        <ClearOutCard
          space={space}
          mayClear={may("manage_storage")}
          onReview={() => {
            change({ ...EVERYTHING, state: space.unused.files > 0 ? "unused" : "loose", sort: "largest" });
            document.getElementById("stored-files")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
          }}
        />
        <PeopleCard people={space.people.slice(0, 4)} picked={query.uploader} onPick={(id) => change({ uploader: id })} />
      </div>
      <FileList query={query} onQuery={change} uploaderName={query.uploader ? (uploader?.username ?? "one person") : null} mayDelete={may("delete_files")} />
    </div>
  );
}
