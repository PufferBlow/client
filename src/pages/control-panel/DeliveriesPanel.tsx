import { useState } from "react";
import { Button, EmptyState, ErrorState, LoadingState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pufferblow/spines";
import { Paged } from "../../components/ui/Paged";
import { DELIVERY_STATUSES, type Delivery, type DeliveryStatus, inboxHost, useDeliveries } from "../../features/federation/deliveries";
import { ago } from "../../features/health/format";
import { classifyAuthError } from "../../utils/authErrors";

const LABEL: Record<DeliveryStatus, string> = { pending: "Pending", delivered: "Delivered", failed: "Failed" };
const COLOUR: Record<DeliveryStatus, string> = { pending: "#e6c15c", delivered: "#9fd487", failed: "#e2654f" };

/** "in 30 s", "in 5 min", "in 6 h", from an ISO time still to come. */
function until(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  if (Number.isNaN(seconds)) return "–";
  if (seconds <= 0) return "Due now";
  if (seconds < 60) return `in ${seconds} s`;
  if (seconds < 3600) return `in ${Math.round(seconds / 60)} min`;
  if (seconds < 86400) return `in ${Math.round(seconds / 3600)} h`;
  return `in ${Math.round(seconds / 86400)} d`;
}

/** What this instance is sending to others, and what did not get there. Read only: the server retries on its own. */
export function DeliveriesPanel() {
  const [filter, setFilter] = useState<DeliveryStatus | null>(null);
  const { data, isPending, error, refetch } = useDeliveries(filter);
  const sent = data ? (filter ? data.counts[filter] : DELIVERY_STATUSES.reduce((sum, status) => sum + data.counts[status], 0)) : 0;

  return (
    <section aria-label="Deliveries" className="flex min-w-0 flex-col gap-4 rounded-lg bg-background-secondary p-4">
      <div className="flex flex-col gap-1">
        <span className="pb-title text-base">Deliveries</span>
        <span className="pb-meta text-xs">What this instance has sent to others, newest first. A failed send is retried for about three days.{data && data.deliveries.length < sent && ` Only the newest ${data.deliveries.length} are listed.`}</span>
      </div>

      {isPending ? (
        <LoadingState message="Loading deliveries…" shape="table" />
      ) : error || !data ? (
        <ErrorState title="Couldn't load deliveries" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {DELIVERY_STATUSES.map((status) => (
              <Button
                variant="plain"
                key={status}
                type="button"
                aria-pressed={filter === status}
                aria-label={`${LABEL[status]}: ${data.counts[status]}`}
                onClick={() => setFilter(filter === status ? null : status)}
                className={`flex items-center gap-2 rounded-pill border-0 px-3 py-1.5 text-sm font-semibold text-text hover:bg-surface-tertiary ${filter === status ? "bg-surface-tertiary" : "bg-surface-secondary"}`}
              >
                <span className="size-[7px] rounded-full" style={{ background: COLOUR[status] }} />
                {LABEL[status]}
                <span className="tabular-nums text-text-tertiary">{data.counts[status]}</span>
              </Button>
            ))}
          </div>

          {data.deliveries.length === 0 ? (
            <EmptyState
              title={filter ? `Nothing is ${LABEL[filter].toLowerCase()}` : "Nothing sent yet"}
              description={filter ? "No delivery has that status." : "Messages and follows sent to other instances show up here."}
            />
          ) : (
            <Paged label="Delivery pages" items={data.deliveries} of={filter ?? "all"}>
              {(rows) => (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">What</TableHead>
                        <TableHead scope="col">To</TableHead>
                        <TableHead scope="col">Status</TableHead>
                        <TableHead scope="col">Tries</TableHead>
                        <TableHead scope="col">Queued</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((delivery, index) => (
                        <DeliveryRow key={`${delivery.created_at} ${delivery.inbox_url} ${index}`} delivery={delivery} />
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Paged>
          )}
        </>
      )}
    </section>
  );
}

function DeliveryRow({ delivery }: { delivery: Delivery }) {
  return (
    <TableRow>
      <TableCell className="font-semibold">{delivery.activity_type}</TableCell>
      <TableCell title={delivery.inbox_url}>{inboxHost(delivery.inbox_url)}</TableCell>
      <TableCell>
        <span className="inline-flex items-center gap-[7px] font-semibold">
          <span className="size-2 rounded-full" style={{ background: COLOUR[delivery.status] }} />
          {LABEL[delivery.status] ?? delivery.status}
        </span>
        {delivery.next_attempt_at && <span className="pb-meta block text-xs">Next try {until(delivery.next_attempt_at)}</span>}
        {delivery.last_error && delivery.status !== "delivered" && <span className="pb-meta block max-w-[40ch] break-words text-xs">{delivery.last_error}</span>}
      </TableCell>
      <TableCell className="tabular-nums">{delivery.attempts}</TableCell>
      <TableCell className="whitespace-nowrap">{ago(delivery.created_at)}</TableCell>
    </TableRow>
  );
}
