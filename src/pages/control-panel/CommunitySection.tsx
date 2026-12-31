import { useState, type FormEvent } from "react";
import { Copy } from "lucide-react";
import { Button, ErrorState, Input, Label, LoadingState } from "@pufferblow/spines";
import { Panel } from "../../components/control-panel/Panel";
import { FeedbackLine, SwitchRow } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { type Community, useChangeCommunity, useCommunity } from "../../features/federation/community";
import type { JoinMode } from "../../features/server/types";
import { copyToClipboard } from "../../lib/clipboard";
import { showToast } from "../../lib/toast";
import { ApiError } from "../../services/api";
import { classifyAuthError } from "../../utils/authErrors";

const NAME_MAX = 32;

/** What following it leads to, given who may join. */
const LETS_IN: Record<JoinMode, string> = {
  open: "Anyone who follows it joins right away.",
  request: "Following it asks to join. You answer under Join requests.",
  invite: "The server is invite only, so nobody can join by following it. Change who can join under Settings.",
};

/** The address other software can follow to join this server: turn it on, name it, see how many came that way. */
export function CommunitySection() {
  const { data, isPending, error, refetch } = useCommunity();
  if (isPending) return <LoadingState message="Loading the community address…" shape="form" />;
  if (error instanceof ApiError && error.status === 404) return <p className="pb-meta m-0 text-sm">This server is too old for a community address. Update it to get one.</p>;
  if (error || !data) return <ErrorState title="Couldn't load the community address" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />;
  // Keyed by its name, so the field shows it the way the server kept it.
  return <Editor key={data.name} community={data} />;
}

function Editor({ community }: { community: Community }) {
  const change = useChangeCommunity();
  const save = useSave("Saved.");
  const [name, setName] = useState(community.name);
  const wanted = name.trim().toLowerCase();
  const host = community.address.slice(community.name.length + 1);

  const rename = (e: FormEvent) => {
    e.preventDefault();
    void save.run(() => change.mutateAsync({ name: wanted }).then(() => undefined));
  };
  const copy = async () => {
    const copied = await copyToClipboard(community.address);
    showToast(copied ? "Address copied." : "Couldn't copy the address.", copied ? "info" : "error");
  };

  return (
    <Panel description="People on Mastodon, Lemmy and the like can search for this address and follow it to join, without an account here.">
      <div className="flex max-w-xl flex-col gap-5">
        <SwitchRow
          label="Let people join by following"
          hint={community.enabled ? LETS_IN[community.join_mode] : "Off, nobody new can find it. Those who already joined this way stay."}
          checked={community.enabled}
          onChange={(enabled) => void save.run(() => change.mutateAsync({ enabled }).then(() => undefined))}
        />
        <form onSubmit={rename} className="flex flex-col gap-1.5">
          <Label htmlFor="community-name" className="text-sm text-text-tertiary">
            Name
          </Label>
          <div className="flex items-start gap-2">
            <Input id="community-name" value={name} maxLength={NAME_MAX} autoComplete="off" spellCheck={false} aria-describedby="community-host" onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="secondary" className="h-11" loading={change.isPending} disabled={!wanted || wanted === community.name}>
              Rename
            </Button>
          </div>
          <span id="community-host" className="text-xs text-text-muted">
            The part before @{host}. 2 to 32 letters, digits, dots, dashes or underscores.
          </span>
        </form>
        <FeedbackLine feedback={save.feedback} />
        <dl className="m-0 grid gap-4 border-t border-border-secondary pt-4 sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="pb-meta text-xs">Address</dt>
            <dd className="m-0 mt-1 flex items-center gap-2 text-base font-semibold">
              <span className="min-w-0 break-all">{community.address}</span>
              <Button variant="plain" type="button" aria-label="Copy address" title="Copy address" onClick={() => void copy()} className="grid size-7 shrink-0 place-items-center rounded-md text-text-tertiary hover:bg-hover hover:text-text">
                <Copy size={14} aria-hidden="true" />
              </Button>
            </dd>
          </div>
          <div>
            <dt className="pb-meta text-xs">Joined by following</dt>
            <dd className="m-0 mt-1 text-base font-semibold tabular-nums">{community.followers.toLocaleString()}</dd>
          </div>
        </dl>
      </div>
    </Panel>
  );
}
