import { useMemo, useState, type FormEvent } from "react";
import { ChevronRight } from "lucide-react";
import { Button, defaultBannerCss, EmptyState, ErrorState, Input, LoadingState, SpaceIcon, Switch } from "@pufferblow/spines";
import {
  blockReasonLabel,
  FEDERATION_MODES,
  PEER_STATUSES,
  type FederationMode,
  type Peer,
  type PeerStatus,
  type PolicyKey,
  usePeerAdmin,
  usePeers,
} from "../../features/federation/peers";
import { Pagination } from "../../components/ui/Pagination";
import { usePages } from "../../components/ui/usePages";
import { ago } from "../../features/health/format";
import { classifyAuthError } from "../../utils/authErrors";
import { BlockDialog } from "./BlockDialog";
import { DeliveriesPanel } from "./DeliveriesPanel";

const STATUS_LABEL: Record<PeerStatus, string> = { federating: "Federating", pending: "Pending", limited: "Limited", blocked: "Blocked" };
const STATUS_COLOUR: Record<PeerStatus, string> = { federating: "#9fd487", pending: "#e6c15c", limited: "#9a9a9a", blocked: "#e2654f" };
const STATUS_TINT: Record<PeerStatus, string> = {
  federating: "rgba(159,212,135,.14)",
  pending: "rgba(230,193,92,.14)",
  limited: "rgba(154,154,154,.14)",
  blocked: "rgba(226,101,79,.14)",
};

const MODES: Record<FederationMode, { label: string; help: string }> = {
  open: { label: "Open", help: "Any instance can federate unless you block it." },
  allowlist: { label: "Allowlist", help: "Only instances you approve can federate. New ones wait in Pending." },
  closed: { label: "Closed", help: "No federation. Members only see this instance." },
};

const POLICIES: ReadonlyArray<{ key: PolicyKey; name: string; help: string }> = [
  { key: "media", name: "Media", help: "Show pictures and files from this instance" },
  { key: "voice", name: "Cross-instance voice", help: "Its users can join your voice rooms (recorded; not enforced yet)" },
  { key: "discover", name: "Show in Discover", help: "List its public spaces for your members (recorded; not enforced yet)" },
];

const COLUMNS = "grid-cols-[minmax(0,1fr)_70px_110px_104px_14px]";

function StatusPill({ status }: { status: PeerStatus }) {
  return (
    <span className="inline-flex h-6 w-fit items-center gap-1.5 rounded-pill px-2.5 text-xs font-semibold" style={{ color: STATUS_COLOUR[status], background: STATUS_TINT[status] }}>
      <span className="size-1.5 rounded-full" style={{ background: STATUS_COLOUR[status] }} />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** The sentence a failed change gets: the server's reason, or a retry hint. */
function reason(error: unknown): string {
  return classifyAuthError(error, "That did not work. Try again.").message;
}

/**
 * Peers: the instances this one federates with, and the rules for each. The mode frames everything
 * (open, allowlist, closed); a peer's status (federating, pending, limited, blocked) and its three
 * switches decide what is shared with it. Only the media switch is enforced today; the others are
 * recorded for the parts that will use them, and say so.
 */
export function PeersSection() {
  const { data, isPending, error, refetch } = usePeers();
  const admin = usePeerAdmin();
  const [filter, setFilter] = useState<PeerStatus | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [newHost, setNewHost] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<string | null>(null);

  const peers = data?.peers;
  const rows = useMemo(() => (peers ?? []).filter((p) => !filter || p.status === filter), [peers, filter]);
  const { rows: shown, top, pager } = usePages(rows, filter ?? "all");
  const selected: Peer | undefined = shown.find((p) => p.host === picked) ?? shown[0];

  const run = async (change: Promise<unknown>) => {
    setProblem(null);
    try {
      await change;
    } catch (failure) {
      setProblem(reason(failure));
    }
  };

  const addPeer = (event: FormEvent) => {
    event.preventDefault();
    const host = newHost.trim();
    if (!host) return;
    void run(admin.add.mutateAsync({ host, status: "federating" }).then(() => setNewHost("")));
  };

  if (isPending) return <LoadingState message="Loading peers…" shape="table" />;
  if (error || !data) return <ErrorState title="Couldn't load peers" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />;

  return (
    <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_280px]">
      <section aria-label="Peers" className="flex min-w-0 flex-col gap-4 rounded-lg bg-background-secondary p-4">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {PEER_STATUSES.map((status) => (
            <Button variant="plain"
              key={status}
              type="button"
              aria-pressed={filter === status}
              aria-label={`${STATUS_LABEL[status]}: ${data.counts[status]}`}
              onClick={() => setFilter(filter === status ? null : status)}
              className={`flex flex-col gap-3 rounded-lg border-0 p-3.5 text-left text-text transition-colors duration-(--motion-fast) hover:bg-surface-tertiary ${filter === status ? "bg-surface-tertiary" : "bg-surface-secondary"}`}
            >
              <span className="pb-section-label flex items-center gap-[7px] text-text-tertiary">
                <span className="size-[7px] rounded-full" style={{ background: STATUS_COLOUR[status] }} />
                {STATUS_LABEL[status]}
              </span>
              <span className="pb-data-figure">{data.counts[status]}</span>
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3.5 rounded-lg bg-surface-secondary px-3 py-2.5">
          <span className="pb-section-label text-text-tertiary">Mode</span>
          <div role="group" aria-label="Federation mode" className="flex gap-1 rounded-md bg-surface p-1">
            {FEDERATION_MODES.map((mode) => (
              <Button variant="plain"
                key={mode}
                type="button"
                aria-pressed={mode === data.mode}
                disabled={admin.setMode.isPending}
                onClick={() => mode !== data.mode && void run(admin.setMode.mutateAsync(mode))}
                className={`h-7 rounded-[7px] border-0 px-3 text-sm font-semibold ${mode === data.mode ? "bg-surface-tertiary text-text" : "bg-transparent text-text-faint hover:text-text"}`}
              >
                {MODES[mode].label}
              </Button>
            ))}
          </div>
          <span className="min-w-0 flex-1 text-xs leading-snug text-text-tertiary">{MODES[data.mode].help}</span>
        </div>

        <form onSubmit={addPeer} className="flex items-start gap-2" aria-label="Add a peer">
          <Input aria-label="Instance to add" placeholder="Add an instance, like mesh.garden" value={newHost} onChange={(e) => setNewHost(e.target.value)} className="h-10" />
          <Button type="submit" size="md" variant="secondary" loading={admin.add.isPending} disabled={!newHost.trim()}>
            Add peer
          </Button>
        </form>

        {problem && (
          <p role="alert" className="pb-error m-0">
            {problem}
          </p>
        )}

        {rows.length === 0 ? (
          data.peers.length === 0 ? (
            <EmptyState title="No peers yet" description="Instances show up here when they first reach this one, when someone follows a person there, or when you add one." />
          ) : (
            <EmptyState title={`Nothing is ${filter ? STATUS_LABEL[filter].toLowerCase() : "here"}`} description="No instance has that status." />
          )
        ) : (
          <div ref={top} className="flex scroll-mt-4 flex-col">
            <div className={`pb-section-label grid ${COLUMNS} items-center gap-3 border-b border-border-secondary px-2.5 pb-2 text-text-muted`}>
              <span>{filter ? STATUS_LABEL[filter] : `Instances · ${rows.length}`}</span>
              <span className="text-right">Follows</span>
              <span>Last activity</span>
              <span>Status</span>
              <span />
            </div>
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0 pt-1.5">
              {shown.map((p) => (
                <li key={p.host}>
                  <Button variant="plain"
                    type="button"
                    aria-pressed={selected?.host === p.host}
                    onClick={() => setPicked(p.host)}
                    className={`grid h-[50px] w-full ${COLUMNS} items-center gap-3 rounded-md border-0 px-2.5 text-left text-text-faint transition-colors duration-(--motion-fast) hover:bg-surface-secondary ${selected?.host === p.host ? "bg-surface-tertiary" : "bg-transparent"}`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <SpaceIcon id={p.host} name={p.host} size={34} />
                      <span className="truncate text-sm font-semibold text-text">{p.host}</span>
                    </span>
                    <span className="text-right text-sm tabular-nums text-text-body">{p.follows}</span>
                    <span className="text-sm text-text-body">{ago(p.last_activity)}</span>
                    <span className="inline-flex items-center gap-[7px] text-sm font-semibold text-text-body">
                      <span className="size-2 rounded-full" style={{ background: STATUS_COLOUR[p.status] }} />
                      {STATUS_LABEL[p.status]}
                    </span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
            {pager.pages > 1 && (
              <div className="pt-4">
                <Pagination label="Peer pages" {...pager} />
              </div>
            )}
          </div>
        )}
      </section>

      <aside aria-label="Peer details" className="flex min-h-0 flex-col overflow-hidden rounded-lg bg-background-secondary max-xl:hidden">
        {selected ? (
          <PeerDetails
            key={selected.host}
            peer={selected}
            busy={admin.setStatus.isPending || admin.setPolicy.isPending || admin.remove.isPending || admin.checkNow.isPending}
            onBlock={() => setBlocking(selected.host)}
            onStatus={(status) => void run(admin.setStatus.mutateAsync({ host: selected.host, status }))}
            onPolicy={(key, value) => void run(admin.setPolicy.mutateAsync({ host: selected.host, policy: { [key]: value } }))}
            onCheck={() => void run(admin.checkNow.mutateAsync(selected.host).then((found) => !found && setProblem(`${selected.host} did not say what it is.`)))}
            onRemove={() => void run(admin.remove.mutateAsync(selected.host).then(() => setPicked(null)))}
          />
        ) : (
          <div className="grid flex-1 place-items-center p-6">
            <EmptyState title="Pick a peer" description="Its details and rules show up here." />
          </div>
        )}
      </aside>

      <DeliveriesPanel />

      {blocking && (
        <BlockDialog title={`Block ${blocking}?`} reasons={data.block_reasons} onBlock={(why) => admin.setStatus.mutateAsync({ host: blocking, status: "blocked", ...why })} onClose={() => setBlocking(null)} />
      )}
    </div>
  );
}

function PeerDetails({
  peer,
  busy,
  onBlock,
  onStatus,
  onPolicy,
  onCheck,
  onRemove,
}: {
  peer: Peer;
  busy: boolean;
  onBlock: () => void;
  onStatus: (status: PeerStatus) => void;
  onPolicy: (key: PolicyKey, value: boolean) => void;
  onCheck: () => void;
  onRemove: () => void;
}) {
  const known = [peer.software, peer.version].filter(Boolean).join(" ");
  // A blocked or pending instance gets nothing, whatever the switches were: they cannot be changed until it is let in.
  const switchesLocked = peer.status === "blocked" || peer.status === "pending";
  return (
    <>
      <div className="h-[88px] shrink-0" style={{ background: defaultBannerCss(peer.host) }} />
      <div className="flex flex-1 flex-col gap-3.5 px-4 pb-4">
        <span className="-mt-7 w-fit rounded-[30%] shadow-[0_0_0_4px_var(--color-background-secondary)]">
          <SpaceIcon id={peer.host} name={peer.host} size={56} />
        </span>
        <div className="flex flex-col gap-1">
          <span className="pb-title text-xl">{peer.host}</span>
          <span className="pb-meta text-xs">{known ? `${known}${peer.users !== null ? ` · ${peer.users} users` : ""}` : "Software not known. Use Check now."}</span>
        </div>
        <StatusPill status={peer.status} />
        {peer.status === "blocked" && !!peer.block_reasons?.length && (
          <p className="m-0 text-sm leading-snug text-text-body">
            {peer.block_reasons.map(blockReasonLabel).join(", ")}
            {peer.blocked_at && <span className="text-text-muted"> · {ago(peer.blocked_at)}</span>}
            {peer.block_note && <span className="mt-1 block break-words text-text-tertiary">{peer.block_note}</span>}
          </p>
        )}
        <div className="h-px bg-border-secondary" />
        <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-3.5">
          {[
            ["Follows", String(peer.follows)],
            ["Last activity", ago(peer.last_activity)],
            ["Latency", peer.latency_ms === null ? "–" : `${peer.latency_ms} ms`],
            ["Last delivery", peer.last_delivery_at ? `${ago(peer.last_delivery_at)}${peer.last_delivery_ok === false ? " (failed)" : ""}` : "–"],
          ].map(([name, value]) => (
            <div key={name} className="flex min-w-0 flex-col gap-1">
              <dt className="pb-meta text-xs">{name}</dt>
              <dd className="m-0 text-base font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="h-px bg-border-secondary" />
        <span className="pb-section-label text-text-tertiary">Policy for this instance</span>
        {POLICIES.map(({ key, name, help }) => (
          <div key={key} className="grid grid-cols-[minmax(0,1fr)_36px] items-center gap-3" title={switchesLocked ? `Nothing is shared with a ${peer.status} instance.` : undefined}>
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold">{name}</span>
              <span className="pb-meta text-xs leading-snug">{help}</span>
            </div>
            <Switch aria-label={name} checked={peer.policy[key]} disabled={switchesLocked || busy} onCheckedChange={(checked) => onPolicy(key, checked)} />
          </div>
        ))}
        <div className="mt-auto flex flex-col gap-2">
          <div className="flex gap-2">
            {peer.status !== "federating" && (
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => onStatus("federating")}>
                Accept
              </Button>
            )}
            {peer.status !== "limited" && peer.status !== "blocked" && (
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => onStatus("limited")}>
                Limit
              </Button>
            )}
            {peer.status !== "blocked" && (
              <Button variant="danger" className="flex-1" disabled={busy} onClick={onBlock}>
                Block
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="flex-1" disabled={busy} onClick={onCheck}>
              Check now
            </Button>
            {/* Forgetting a blocked instance would let it back in without saying so. */}
            <Button variant="ghost" size="sm" className="flex-1" disabled={busy || peer.status === "blocked"} title={peer.status === "blocked" ? "Unblock it first" : undefined} onClick={onRemove}>
              Remove
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
