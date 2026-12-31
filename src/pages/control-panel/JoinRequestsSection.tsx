import { useState } from "react";
import { Check, X } from "lucide-react";
import { Paged } from "../../components/ui/Paged";
import { Panel, Tag } from "../../components/control-panel/Panel";
import { FeedbackLine } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { Button, ErrorState, LoadingState, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Tabs, TabsList, TabsTrigger, TabsContent } from "@pufferblow/spines";
import { useDecideJoinRequest, useJoinRequests, type JoinRequest } from "../../features/admin/access";
import { classifyAuthError } from "../../utils/authErrors";

const TABS: { id: JoinRequest["status"]; label: string }[] = [
  { id: "pending", label: "Waiting" },
  { id: "approved", label: "Approved" },
  { id: "denied", label: "Declined" },
];

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/** Requests to join, for the owner and the moderators: who asked, what they said, and approve or decline. */
export function JoinRequestsSection() {
  const [tab, setTab] = useState<JoinRequest["status"]>("pending");
  const { data, isPending, error, refetch } = useJoinRequests(tab);
  const decide = useDecideJoinRequest();
  const save = useSave("Done.");

  const act = (request: JoinRequest, approve: boolean) => void save.run(() => decide.mutateAsync({ id: request.request_id, approve }).then(() => undefined));
  const mode = data?.join_mode;

  return (
    <Panel
      description={
        mode === "request"
          ? "People ask to join; you decide. Someone from another server is let in the next time they check."
          : "Requests only arrive when the server is set to Request to join (Settings, Who can join). Earlier ones are kept here."
      }
    >
      <Tabs value={tab} onValueChange={(next) => setTab(next as JoinRequest["status"])} className="flex flex-col gap-4">
        <TabsList aria-label="Request status" className="w-fit rounded-lg bg-background p-1">
          {TABS.map(({ id, label }) => (
            <TabsTrigger
              key={id}
              value={id}
              variant="plain"
              className="flex cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-3.5 py-[7px] text-sm text-text-tertiary hover:text-text data-[state=active]:bg-surface-tertiary data-[state=active]:font-semibold data-[state=active]:text-text"
            >
              {label}
              {id === "pending" && !!data?.pending && <span className="min-w-5 rounded-pill bg-error px-1.5 text-center text-xs font-semibold text-on-error">{data.pending}</span>}
            </TabsTrigger>
          ))}
        </TabsList>
        <FeedbackLine feedback={save.feedback} />

        <TabsContent value={tab} className="flex flex-col gap-4">
        {isPending ? (
          <LoadingState message="Loading requests…" shape="table" />
        ) : error || !data ? (
          <ErrorState title="Couldn't load requests" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />
        ) : data.requests.length === 0 ? (
          <p className="pb-meta m-0 text-sm">{tab === "pending" ? "Nobody is waiting." : "Nothing here yet."}</p>
        ) : (
          <Paged label="Request pages" items={data.requests} of={tab}>
            {(rows) => (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Who</TableHead>
                    <TableHead scope="col">Note</TableHead>
                    <TableHead scope="col">Asked</TableHead>
                    <TableHead scope="col">
                      <span className="sr-only">Decide</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((request) => (
                    <TableRow key={request.request_id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{request.handle.split("@")[0]}</span>
                          {request.kind !== "local" && request.home_host ? <span className="text-xs text-text-muted">@{request.home_host}</span> : null}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[320px] text-text-tertiary">{request.kind === "follow" ? "Followed the community address" : (request.message ?? "")}</TableCell>
                      <TableCell className="text-text-tertiary">{when(request.created_at)}</TableCell>
                      <TableCell className="text-right">
                        {request.status === "pending" ? (
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="secondary" disabled={decide.isPending} aria-label={`Decline ${request.handle}`} onClick={() => act(request, false)}>
                              <X size={14} aria-hidden="true" />
                              Decline
                            </Button>
                            <Button size="sm" disabled={decide.isPending} aria-label={`Approve ${request.handle}`} onClick={() => act(request, true)}>
                              <Check size={14} aria-hidden="true" />
                              Approve
                            </Button>
                          </div>
                        ) : (
                          <Tag tone={request.status === "approved" ? "green" : "red"}>{request.status === "approved" ? "Approved" : "Declined"}</Tag>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Paged>
        )}
        </TabsContent>
      </Tabs>
    </Panel>
  );
}
