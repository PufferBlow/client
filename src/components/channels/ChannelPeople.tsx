import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, Input } from "@pufferblow/spines";
import { seesEveryChannel } from "../../features/channels/permissions";
import { useMyProfile, useUsers } from "../../features/users/hooks";
import { personName } from "../../lib/personName";
import { Avatar } from "../dashboard/Avatar";

const MOST_MATCHES = 5;

/** Who a private channel is open to: a search to add people, and those added so far. */
export function ChannelPeople({ people, onChange, autoFocus }: { people: string[]; onChange: (people: string[]) => void; autoFocus?: boolean }) {
  const { data: everyone = [] } = useUsers();
  const home = useMyProfile().data?.origin_server;
  const users = everyone.map((u) => ({ ...u, username: personName({ username: u.username, host: u.origin_server }, home) }));
  const [query, setQuery] = useState("");

  const always = users.filter(seesEveryChannel);
  const addable = users.filter((u) => !seesEveryChannel(u) && !people.includes(u.user_id) && u.membership_status !== "kicked");
  const wanted = query.trim().toLowerCase();
  const matches = wanted ? addable.filter((u) => u.username.toLowerCase().includes(wanted)).slice(0, MOST_MATCHES) : [];
  const added = people.map((id) => users.find((u) => u.user_id === id) ?? { user_id: id, username: "Unknown member", avatar_url: null });

  const add = (id: string) => {
    onChange([...people, id]);
    setQuery("");
  };

  return (
    <div className="flex flex-col gap-2">
      <Input
        type="search"
        className="[&::-webkit-search-cancel-button]:hidden"
        aria-label="Add people"
        placeholder="Add people by name"
        autoFocus={autoFocus}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault(); // Enter picks the first match; it does not save the form.
          if (matches[0]) add(matches[0].user_id);
        }}
      />
      {wanted && (
        <ul aria-label="People you can add" className="m-0 list-none rounded-md bg-surface-secondary p-1">
          {matches.map((u) => (
            <li key={u.user_id}>
              <Button
                variant="plain"
                type="button"
                aria-label={`Add ${u.username}`}
                onClick={() => add(u.user_id)}
                className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-sm px-2 text-left text-sm text-text-body hover:bg-active hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
              >
                <Avatar name={u.username} src={u.avatar_url} seed={u.user_id} size={24} />
                <span className="min-w-0 flex-1 truncate">{u.username}</span>
                <Plus size={15} aria-hidden="true" />
              </Button>
            </li>
          ))}
          {matches.length === 0 && <li className="px-2 py-2 text-sm text-text-muted">Nobody to add by that name.</li>}
        </ul>
      )}
      {added.length > 0 && (
        <ul aria-label="People who can see it" className="m-0 flex list-none flex-wrap gap-2 p-0">
          {added.map((u) => (
            <li key={u.user_id} className="flex h-9 items-center gap-2 rounded-full bg-surface-secondary pl-1.5 pr-1 text-sm">
              <Avatar name={u.username} src={u.avatar_url} seed={u.user_id} size={24} />
              <span className="max-w-40 truncate">{u.username}</span>
              <Button
                variant="plain"
                type="button"
                aria-label={`Remove ${u.username}`}
                onClick={() => onChange(people.filter((id) => id !== u.user_id))}
                className="grid size-6 cursor-pointer place-items-center rounded-full text-text-tertiary hover:bg-active hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
              >
                <X size={14} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {always.length > 0 && (
        <p className="m-0 text-sm text-text-tertiary">
          {always.length > 3 ? `${always.length} people` : always.map((u) => u.username).join(", ")} can always see it because of their role.
        </p>
      )}
    </div>
  );
}
