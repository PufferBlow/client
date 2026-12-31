import { useChannelTags, withTagWords } from "../../lib/channelTags";
import { personName } from "../../lib/personName";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { useChannels } from "../channels/hooks";
import { conversationPath } from "../dms/api";
import { useConversations } from "../dms/hooks";
import { useDmUnread } from "../dms/unread";
import { PING_TYPES, useNotifications } from "../notifications/hooks";
import { useMyProfile, useUsers } from "../users/hooks";
import { badgePicture } from "./badge";

/** A desktop notification that brings the window back and goes to what it is about. */
function announce(title: string, body: string, tag: string, open: () => void): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    // Silent: the app plays its own ping.
    const notification = new Notification(title, { body, tag, silent: true });
    notification.onclick = () => {
      window.electron?.desktop.show();
      window.focus();
      open();
    };
  } catch {
    // Some systems refuse notifications from a page; the badge still shows the count.
  }
}

/**
 * What the desktop app shows outside its window: the unread count on the dock or taskbar, a notification for a ping
 * or direct message that arrives while you are elsewhere, and the routes asked for by links and the menu.
 */
export function useDesktopPresence(): void {
  const navigate = useNavigate();
  const desktop = window.electron?.desktop;
  const { data: notifications } = useNotifications();
  const { data: conversations } = useConversations();
  const { data: channels } = useChannels();
  const { data: users } = useUsers();
  const { data: me } = useMyProfile();
  const { read: readTag } = useChannelTags();
  const { countFor, total } = useDmUnread(conversations ?? []);

  useEffect(() => {
    if (!desktop) return;
    void desktop.takeLink().then((route) => route && navigate(route));
    return desktop.onNavigate((route) => navigate(route));
  }, [desktop, navigate]);

  const pings = (notifications ?? []).filter((n) => !n.read && PING_TYPES.has(n.type));
  const unread = pings.length + total;
  useEffect(() => {
    desktop?.badge(unread, unread > 0 ? badgePicture(unread) : null);
  }, [desktop, unread]);
  useEffect(() => () => desktop?.badge(0, null), [desktop]);

  // What was already waiting when the list first loaded is not news.
  const seenPings = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!desktop || !notifications) return;
    const seen = seenPings.current;
    seenPings.current = new Set(notifications.map((n) => n.id));
    if (!seen || document.hasFocus()) return;
    for (const n of notifications) {
      if (seen.has(n.id) || n.read || !PING_TYPES.has(n.type) || !n.channelId) continue;
      const actor = users?.find((u) => u.user_id === n.actorUserId);
      const who = actor ? personName({ username: actor.username, host: actor.origin_server }, me?.origin_server) : "Someone";
      const channel = channels?.find((c) => c.channel_id === n.channelId)?.channel_name;
      const what = n.type === "reply" ? "replied to you" : "mentioned you";
      const path = `/dashboard/channels/${encodeURIComponent(n.channelId)}`;
      announce(`${who} ${what}${channel ? ` in #${channel}` : ""}`, withTagWords(n.preview?.text ?? "", readTag), n.id, () => navigate(path));
    }
  }, [desktop, notifications, users, channels, me?.origin_server, navigate, readTag]);

  const seenDms = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    if (!desktop || !conversations) return;
    const seen = seenDms.current;
    seenDms.current = new Map(conversations.map((c) => [c.id, countFor(c)]));
    if (!seen || document.hasFocus()) return;
    for (const c of conversations) {
      if (countFor(c) <= (seen.get(c.id) ?? 0)) continue;
      const path = conversationPath(c, me?.origin_server);
      // Not the text: a direct message is end-to-end encrypted, and the system keeps its notification history.
      announce(personName({ username: c.peerUsername, host: c.peerHost }, me?.origin_server), "Sent you a direct message", c.id, () => navigate(path));
    }
  });
}
