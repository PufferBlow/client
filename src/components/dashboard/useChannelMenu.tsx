import { useState } from "react";
import { useMatch, useNavigate } from "react-router";
import { ChannelDialogs, type ChannelDialog } from "../channels/ChannelDialogs";
import { useChannels } from "../../features/channels/hooks";
import { ChannelMenu } from "./ChannelMenu";
import type { MenuPoint, Notify } from "./useSidebarMenus";

/**
 * Right-click (or "more") menu for channel rows in the sidebar. Returns `open` to attach to rows
 * and `node` to render once. Targets are tracked by channel id and looked up in the live list, so
 * a channel that is renamed, deleted or reordered never leaves a stale menu behind.
 */
export function useChannelMenu(notify: Notify) {
  const navigate = useNavigate();
  const activeChannelId = useMatch("/dashboard/channels/:channelId")?.params.channelId;

  const [menu, setMenu] = useState<({ id: string } & MenuPoint) | null>(null);
  const [dialog, setDialog] = useState<ChannelDialog>(null);

  const { data: channels } = useChannels();
  const channel = menu ? channels?.find((c) => c.channel_id === menu.id) : undefined;
  if (menu && channels && !channel) setMenu(null);

  return {
    open: (channelId: string, point: MenuPoint) => setMenu({ id: channelId, ...point }),
    node: (
      <>
        {menu && channel && <ChannelMenu channel={channel} point={menu} notify={notify} onDialog={setDialog} onClose={() => setMenu(null)} />}
        <ChannelDialogs
          dialog={dialog}
          onClose={() => setDialog(null)}
          onDone={(message) => notify(message)}
          onDeleted={(deleted) => {
            if (deleted.channel_id === activeChannelId) navigate("/dashboard/channels");
          }}
        />
      </>
    ),
  };
}
