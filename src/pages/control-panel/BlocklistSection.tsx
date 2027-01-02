import { useState, type FormEvent } from "react";
import { Button, EmptyState, ErrorState, Input, LoadingState, SpaceIcon, Textarea } from "@pufferblow/spines";
import { ChoiceRow } from "../../components/ui/ChoiceRow";
import { Paged } from "../../components/ui/Paged";
import { blockReasonLabel, type BlocklistSharing, type BlockWhy, type ImportResult, parseHostList, peerHost, usePeerAdmin, usePeers } from "../../features/federation/peers";
import { ago } from "../../features/health/format";
import { classifyAuthError } from "../../utils/authErrors";
import { AdoptBlocks } from "./AdoptBlocks";
import { BlockDialog } from "./BlockDialog";

const MAX_IMPORT = 500;

const SHARING: ReadonlyArray<{ value: BlocklistSharing; label: string; help: string }> = [
  { value: "private", label: "Only you", help: "Nobody else can read your list." },
  { value: "federating", label: "Federated", help: "Instances you federate with can read it." },
  { value: "public", label: "Everyone", help: "Anyone can read it, including those on it." },
];

/**
 * Blocklist: the instances this one refuses. Blocking someone here is the same as setting a peer to
 * Blocked on the Peers page; this is the place to see them all, add many at once (a shared list), and
 * let one back in.
 */
export function BlocklistSection() {
  const { data, isPending, error, refetch } = usePeers();
  const admin = usePeerAdmin();
  const [host, setHost] = useState("");
  const [list, setList] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  /** What the dialog is asking a reason for: one instance, or the whole pasted list. */
  const [asking, setAsking] = useState<{ host: string } | "list" | null>(null);

  if (isPending) return <LoadingState message="Loading the blocklist…" shape="table" />;
  if (error || !data) return <ErrorState title="Couldn't load the blocklist" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />;

  const blocked = data.peers.filter((p) => p.status === "blocked");
  const hosts = parseHostList(list);
  const sharing = SHARING.find((choice) => choice.value === data.blocklist_sharing);

  const attempt = async (change: Promise<unknown>) => {
    setProblem(null);
    try {
      await change;
    } catch (failure) {
      setProblem(classifyAuthError(failure, "That did not work. Try again.").message);
    }
  };

  const blockOne = (event: FormEvent) => {
    event.preventDefault();
    const value = peerHost(host);
    if (value) setAsking({ host: value });
  };

  const block = async (why: BlockWhy) => {
    if (asking === "list") {
      setResult(null);
      setResult(await admin.importHosts.mutateAsync({ hosts, status: "blocked", ...why }));
      setList("");
    } else if (asking) {
      const change = { host: asking.host, status: "blocked" as const, ...why };
      // A host that is already a peer is switched to blocked; a new one is added blocked.
      await (data.peers.some((p) => p.host === asking.host) ? admin.setStatus : admin.add).mutateAsync(change);
      setHost("");
    }
  };

  const importList = (event: FormEvent) => {
    event.preventDefault();
    setAsking("list");
  };

  return (
    <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-3">
        <section aria-label="Blocked instances" className="flex min-w-0 flex-col gap-4 rounded-lg bg-background-secondary p-4">
          <form onSubmit={blockOne} aria-label="Block an instance" className="flex items-start gap-2">
            <Input aria-label="Instance to block" placeholder="Block an instance, like noise.example" value={host} onChange={(e) => setHost(e.target.value)} className="h-10" />
            <Button type="submit" variant="danger" disabled={!host.trim()}>
              Block
            </Button>
          </form>
          {problem && (
            <p role="alert" className="pb-error m-0">
              {problem}
            </p>
          )}
          {blocked.length === 0 ? (
            <EmptyState title="Nobody is blocked" description="Blocked instances cannot send this one anything, and nothing is sent to them." />
          ) : (
            <Paged label="Blocked instance pages" items={blocked}>
              {(rows) => (
                <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                  {rows.map((p) => (
                    <li key={p.host} className="flex min-h-[50px] items-center gap-3 rounded-md px-2.5 hover:bg-surface-secondary">
                      <SpaceIcon id={p.host} name={p.host} size={34} />
                      <span className="flex min-w-0 flex-1 flex-col py-1.5">
                        <span className="truncate text-sm font-semibold">{p.host}</span>
                        {!!p.block_reasons?.length && (
                          <span className="truncate text-xs text-text-tertiary" title={p.block_note ?? undefined}>
                            {[p.block_reasons.map(blockReasonLabel).join(", "), p.blocked_at && ago(p.blocked_at), p.adopted_from && `from ${p.adopted_from}`, p.block_note].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </span>
                      <Button variant="ghost" size="sm" aria-label={`Unblock ${p.host}`} disabled={admin.setStatus.isPending} onClick={() => void attempt(admin.setStatus.mutateAsync({ host: p.host, status: "pending" }))}>
                        Unblock
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Paged>
          )}
          <p className="pb-meta m-0 text-xs">Unblocking lets back in the members it cut off, and moves the instance to Pending: it is let in again if the mode is Open, and waits for you otherwise.</p>
        </section>

        {sharing && <AdoptBlocks blocked={new Set(blocked.map((p) => p.host))} />}
      </div>

      <div className="flex flex-col gap-3">
        {sharing && (
          <section aria-label="Who can see your list" className="flex flex-col gap-3 rounded-lg bg-background-secondary p-4">
            <span className="pb-section-label text-text-tertiary">Who can see your list</span>
            <ChoiceRow label="Who can see your list" value={sharing.value} options={SHARING} onChange={(value) => void attempt(admin.setSharing.mutateAsync(value))} />
            <span className="pb-meta text-xs leading-snug">{sharing.help} Your notes are never shared.</span>
          </section>
        )}
        <aside aria-label="Import a list" className="flex flex-col gap-3 rounded-lg bg-background-secondary p-4">
          <span className="pb-section-label text-text-tertiary">Import a shared blocklist</span>
          <form onSubmit={importList} className="flex flex-col gap-3">
            <Textarea variant="plain"
              aria-label="Hosts to block"
              rows={8}
              value={list}
              onChange={(e) => setList(e.target.value)}
              placeholder={"noise.example\nspam.example\n# comments are ignored"}
              className="w-full resize-y rounded-md border-0 bg-surface-secondary p-3 text-sm text-text placeholder:text-text-muted focus:outline-none focus:shadow-[0_0_0_2px_var(--color-background-secondary),0_0_0_4px_var(--color-text)]"
            />
            <span className="pb-meta text-xs">{hosts.length > MAX_IMPORT ? `That is ${hosts.length} hosts; at most ${MAX_IMPORT} at a time.` : `${hosts.length} host${hosts.length === 1 ? "" : "s"} to block. Instances you already know keep their status.`}</span>
            <Button type="submit" variant="secondary" disabled={hosts.length === 0 || hosts.length > MAX_IMPORT}>
              Import
            </Button>
          </form>
          {result && (
            <p role="status" className="m-0 text-sm leading-snug text-text-body">
              Blocked {result.added.length}, skipped {result.skipped.length} already known{result.invalid.length ? `, ${result.invalid.length} not valid (${result.invalid.slice(0, 3).join(", ")}${result.invalid.length > 3 ? "…" : ""})` : ""}.
            </p>
          )}
        </aside>
      </div>
      {asking && (
        <BlockDialog
          title={asking === "list" ? `Block ${hosts.length} instance${hosts.length === 1 ? "" : "s"}?` : `Block ${asking.host}?`}
          reasons={data.block_reasons}
          onBlock={block}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}
