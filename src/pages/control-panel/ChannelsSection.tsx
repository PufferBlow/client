import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Paged } from "../../components/ui/Paged";
import { Panel, Tag } from "../../components/control-panel/Panel";
import { Button, EmptyState, ErrorState, LoadingState, Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@pufferblow/spines";
import { useCategories } from "../../features/channels/categories";
import { useChannels } from "../../features/channels/hooks";
import { TYPE_LABEL } from "../../features/channels/types";
import { ChannelIcon } from "../../components/channels/ChannelIcon";
import { classifyAuthError } from "../../utils/authErrors";
import { ChannelDialogs, type ChannelDialog } from "../../components/channels/ChannelDialogs";
import { CategoriesPanel } from "./CategoriesPanel";

const formatDate = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "–" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
};

const iconButton =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg border-0 bg-transparent text-text-tertiary hover:bg-surface-tertiary hover:text-text";

export function ChannelsSection() {
  const { data, isPending, error, refetch } = useChannels();
  const { data: categories = [] } = useCategories();
  const [dialog, setDialog] = useState<ChannelDialog>(null);
  const message = (err: unknown) => classifyAuthError(err, "Something went wrong. Try again.").message;

  if (isPending) return <LoadingState message="Loading channels…" />;
  if (error) return <ErrorState title="Couldn't load channels" message={message(error)} onRetry={() => void refetch()} />;

  const newButton = (
    <Button size="sm" onClick={() => setDialog({ kind: "create" })}>
      <Plus size={15} aria-hidden="true" />
      New channel
    </Button>
  );

  const categoryName = (id: string | null | undefined) => categories.find((c) => c.category_id === id)?.name;

  return (
    <div className="flex flex-1 flex-col gap-3">
      <CategoriesPanel channels={data} />
      {data.length === 0 ? (
        <EmptyState title="No channels yet" description="Channels you create will show up here." action={newButton} />
      ) : (
        <Panel title={`${data.length} ${data.length === 1 ? "channel" : "channels"}`} description="Create, rename or remove channels." action={newButton} flush>
          <Paged label="Channel pages" items={data} pagerClassName="px-5 pb-4">
            {(rows) => (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Name</TableHead>
                    <TableHead scope="col">Type</TableHead>
                    <TableHead scope="col">Category</TableHead>
                    <TableHead scope="col">Access</TableHead>
                    <TableHead scope="col">Created</TableHead>
                    <TableHead scope="col"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((channel) => {
                    return (
                      <TableRow key={channel.channel_id}>
                        <TableCell>
                          <span className="inline-flex items-center gap-2 font-semibold">
                            <ChannelIcon type={channel.channel_type} isPrivate={channel.is_private} size={15} className="text-text-tertiary" />
                            {channel.channel_name}
                          </span>
                        </TableCell>
                        <TableCell>{TYPE_LABEL[channel.channel_type]}</TableCell>
                        <TableCell className="text-text-tertiary">{categoryName(channel.category_id) ?? "–"}</TableCell>
                        <TableCell>{channel.is_private ? <Tag tone="brass">Private</Tag> : <Tag>Everyone</Tag>}</TableCell>
                        <TableCell className="text-text-tertiary">{formatDate(channel.created_at)}</TableCell>
                        <TableCell className="text-right">
                          <span className="inline-flex gap-1">
                            <Button variant="plain" type="button" className={iconButton} aria-label={`Edit ${channel.channel_name}`} onClick={() => setDialog({ kind: "edit", channel })}>
                              <Pencil size={15} aria-hidden="true" />
                            </Button>
                            <Button variant="plain" type="button" className={iconButton} aria-label={`Delete ${channel.channel_name}`} onClick={() => setDialog({ kind: "delete", channel })}>
                              <Trash2 size={15} aria-hidden="true" />
                            </Button>
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Paged>
        </Panel>
      )}

      <ChannelDialogs dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
