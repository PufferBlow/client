import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { groupChannels, useCategories } from "../channels/categories";
import { useChannels, useMarkChannelRead, useUnreadCounts } from "../channels/hooks";
import { hasText } from "../channels/types";
import { peerHandle } from "../dms/api";
import { useConversations } from "../dms/hooks";
import { lastAppLocation } from "../navigation/lastAppLocation";
import { userKeys } from "../users/hooks";
import type { UserProfile } from "../users/types";
import { isMac } from "./platform";
import { setSwitcherOpen } from "./switcherStore";

/** Anything floating over the app takes Escape for itself. */
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** The entry `step` places from `current`, wrapping around; the first one when `current` is not in the list. */
function neighbour<T>(list: T[], current: number, step: number): T | undefined {
  if (list.length === 0) return undefined;
  return list[current < 0 ? 0 : (current + step + list.length) % list.length];
}

/**
 * The app's global keys: Ctrl/Cmd+K quick switcher, Ctrl/Cmd+, settings, Alt+Up/Down previous and next channel or
 * conversation, Alt+Left/Right history (desktop), Escape to leave settings or mark the channel read.
 */
export function useShortcuts(): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const { data: channels } = useChannels();
  const { data: categories } = useCategories();
  const { data: conversations } = useConversations();
  const { data: unread } = useUnreadCounts();
  const { mutate: markRead } = useMarkChannelRead();

  useEffect(() => {
    const channelId = /^\/dashboard\/channels\/([^/]+)/.exec(pathname)?.[1];
    const conversationId = /^\/dashboard\/dms\/([^/]+)/.exec(pathname)?.[1];
    // Checked before anyone else reacts to the key: by the time it bubbles up, the overlay may be gone.
    let overlayOpen = false;

    const step = (by: number) => {
      if (pathname.startsWith("/dashboard/channels")) {
        const ordered = groupChannels(channels ?? [], categories ?? [])
          .flatMap((group) => group.channels)
          .filter(hasText);
        const next = neighbour(ordered, ordered.findIndex((c) => c.channel_id === decodeURIComponent(channelId ?? "")), by);
        if (next) navigate(`/dashboard/channels/${encodeURIComponent(next.channel_id)}`);
      } else if (pathname.startsWith("/dashboard")) {
        const list = conversations ?? [];
        const next = neighbour(list, list.findIndex((c) => c.id === decodeURIComponent(conversationId ?? "")), by);
        if (!next) return;
        const myHost = queryClient.getQueryData<UserProfile>(userKeys.profile)?.origin_server;
        const peer = peerHandle({ username: next.peerUsername, host: next.peerHost }, myHost);
        navigate(`/dashboard/dms/${encodeURIComponent(next.id)}?peer=${encodeURIComponent(peer)}`);
      }
    };

    const escape = (event: KeyboardEvent) => {
      if (overlayOpen || event.defaultPrevented) return;
      if (/^\/(settings|control-panel)(\/|$)/.test(pathname)) {
        // Not while typing: leaving would throw the edit away.
        if (!(event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable='true']"))) navigate(lastAppLocation());
        return;
      }
      const id = channelId && decodeURIComponent(channelId);
      if (id && (unread?.[id] ?? 0) > 0) markRead(id);
    };

    const onCapture = (event: KeyboardEvent) => {
      if (event.key === "Escape") overlayOpen = document.querySelector(OVERLAY) !== null;
    };

    const onKey = (event: KeyboardEvent) => {
      const mod = isMac() ? event.metaKey : event.ctrlKey;
      const plain = !event.shiftKey && !event.altKey;
      if (mod && plain && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSwitcherOpen(true);
      } else if (mod && plain && event.key === ",") {
        event.preventDefault();
        navigate("/settings");
      } else if (event.altKey && !mod && !event.ctrlKey && !event.shiftKey) {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          step(event.key === "ArrowUp" ? -1 : 1);
        } else if (window.electron && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
          event.preventDefault();
          navigate(event.key === "ArrowLeft" ? -1 : 1);
        }
      } else if (event.key === "Escape" && !mod && plain) {
        escape(event);
      }
    };

    window.addEventListener("keydown", onCapture, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onCapture, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [pathname, navigate, queryClient, channels, categories, conversations, unread, markRead]);
}
