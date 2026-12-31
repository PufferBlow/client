import { useState, type FormEvent } from "react";
import { Paged } from "../../components/ui/Paged";
import { Panel } from "../../components/control-panel/Panel";
import { FeedbackLine } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { Button, ErrorState, Input, LoadingState, Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@pufferblow/spines";
import { useBlockedIpAdmin, useBlockedIps } from "../../features/admin/hooks";
import { classifyAuthError } from "../../utils/authErrors";

/** Blocked IP addresses: requests from these are turned away before they reach the server. */
export function BlockedIpsSection() {
  const { data, isPending, error, refetch } = useBlockedIps();
  const admin = useBlockedIpAdmin();
  const add = useSave("Blocked.");
  const [ip, setIp] = useState("");
  const [reason, setReason] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ip.trim() || !reason.trim()) return;
    void add.run(() => admin.block.mutateAsync({ ip: ip.trim(), reason: reason.trim() }).then(() => undefined)).then((ok) => {
      if (ok) {
        setIp("");
        setReason("");
      }
    });
  };

  return (
    <Panel description="Requests from these addresses are turned away before they reach the server. Add one when someone keeps causing trouble from the same place.">
      <div className="flex flex-col gap-4">
        <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_auto]">
          <Input aria-label="IP address" placeholder="203.0.113.7" value={ip} maxLength={45} onChange={(e) => setIp(e.target.value)} />
          <Input aria-label="Reason" placeholder="Reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          <Button type="submit" loading={add.loading} disabled={!ip.trim() || !reason.trim()}>
            Block
          </Button>
        </form>
        <FeedbackLine feedback={add.feedback} />
        {isPending ? (
          <LoadingState message="Loading blocked addresses…" shape="table" />
        ) : error || !data ? (
          <ErrorState title="Couldn't load blocked addresses" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
        ) : data.length === 0 ? (
          <p className="pb-meta m-0 text-sm">No addresses are blocked.</p>
        ) : (
          <Paged label="Blocked address pages" items={data}>
            {(rows) => (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Address</TableHead>
                    <TableHead scope="col">Reason</TableHead>
                    <TableHead scope="col">Since</TableHead>
                    <TableHead scope="col" className="text-right">Turned away</TableHead>
                    <TableHead scope="col"><span className="sr-only">Unblock</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((entry) => (
                    <TableRow key={entry.ip}>
                      <TableCell className="font-mono text-sm">{entry.ip}</TableCell>
                      <TableCell className="text-text-tertiary">{entry.reason ?? ""}</TableCell>
                      <TableCell className="text-text-tertiary">{new Date(entry.blocked_at).toLocaleDateString()}</TableCell>
                      <TableCell className="text-right tabular-nums">{entry.attempts ?? 0}</TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="secondary" aria-label={`Unblock ${entry.ip}`} onClick={() => admin.unblock.mutate(entry.ip)}>
                          Unblock
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Paged>
        )}
      </div>
    </Panel>
  );
}
