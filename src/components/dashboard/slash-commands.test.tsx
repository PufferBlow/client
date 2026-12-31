import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { botKeys } from "../../features/bots/hooks";
import { answerFrom, commandsFrom, type PrivateAnswer } from "../../features/bots/slash";
import type { Message } from "../../features/messages/types";
import { applyEvent } from "../../features/realtime/applyEvent";
import { CommandClient } from "../../features/realtime/commands";
import { toRealtimeEvent } from "../../features/realtime/events";
import { messageCommands } from "../../features/realtime/messageCommands";
import { renderWithProviders } from "../../test/render";
import { Composer } from "./Composer";
import { MessageItem } from "./MessageItem";
import { PrivateAnswerRow } from "./PrivateAnswerRow";

const commands = commandsFrom([
  { bot_id: "bot:1", bot_name: "Dice", online: true, name: "roll", description: "Roll dice", options: [{ name: "sides", type: "integer" }, { name: "who", type: "user", required: false }] },
  { bot_id: "bot:1", bot_name: "Dice", online: true, name: "ping", description: "", options: [] },
  { bot_id: "bot:2", bot_name: "Sleeper", online: false, name: "wake", description: "", options: [] },
]);

const setup = () => {
  const onRun = vi.fn().mockResolvedValue(undefined);
  const onSend = vi.fn().mockResolvedValue(undefined);
  const onOpen = vi.fn();
  const utils = renderWithProviders(
    <Composer channelName="general" onSend={onSend} mentionables={[{ id: "u1", name: "grace", avatarUrl: null }]} slash={{ commands, onOpen, onRun, channels: [] }} />,
  );
  return { ...utils, onRun, onSend, onOpen, field: screen.getByLabelText("Message #general") };
};

describe("slash commands in the composer", () => {
  it("are asked for and offered when a message starts with /", async () => {
    const { user, field, onOpen } = setup();
    await user.type(field, "hi /");
    expect(onOpen).not.toHaveBeenCalled();
    await user.clear(field);
    await user.type(field, "/");
    expect(onOpen).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("option").map((o) => o.getAttribute("aria-label"))).toEqual(["/ping, Dice", "/roll, Dice", "/wake, Sleeper, offline"]);
  });

  it("ask for their options, and send them as what they are", async () => {
    const { user, field, onRun, onSend } = setup();
    await user.type(field, "/ro{Enter}");
    expect(screen.getByLabelText("sides")).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Needed");
    await user.type(screen.getByLabelText("sides"), "20");
    await user.click(screen.getByRole("button", { name: "who" }));
    await user.click(await screen.findByRole("option", { name: /grace/ }));
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(onRun).toHaveBeenCalledWith(commands[0], { sides: 20, who: "u1" });
    expect(onSend).not.toHaveBeenCalled();
    expect(await screen.findByLabelText("Message #general")).toBeVisible();
  });

  it("say why when the bot can't be reached, and keep what was filled in", async () => {
    const { user, field, onRun } = setup();
    onRun.mockRejectedValue(new Error("Dice is offline right now."));
    await user.type(field, "/roll ");
    await user.keyboard("6{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Dice is offline right now.");
    expect(screen.getByLabelText("sides")).toHaveValue("6");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("form", { name: "/roll" })).not.toBeInTheDocument();
  });

  it("of a bot that is offline can't be picked", async () => {
    const { user, field } = setup();
    await user.type(field, "/wake{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Sleeper is offline right now.");
    expect(screen.queryByRole("form", { name: "/wake" })).not.toBeInTheDocument();
  });

  it("leave a message alone that only looks like one", async () => {
    const { user, field, onSend } = setup();
    await user.type(field, "/shrug{Enter}");
    expect(onSend).toHaveBeenCalledWith({ text: "/shrug", files: [] });
  });
});

describe("a private answer", () => {
  const wire = { interaction_id: "i", id: "a1", channel_id: "c1", bot_id: "bot:1", bot_name: "Dice", command: "roll", content: "You got **4**", created_at: "2026-12-31T12:00:00Z" };
  const frame = { type: "event" as const, id: "e", name: "interaction.replied", channelId: null, seq: null, epoch: null, data: wire };

  it("joins the ones already read for its channel, once", () => {
    const client = new QueryClient();
    const event = toRealtimeEvent(frame)!;
    applyEvent(client, event, { activeChannelId: "c1" });
    expect(client.getQueryData(botKeys.answers("c1"))).toBeUndefined();
    client.setQueryData<PrivateAnswer[]>(botKeys.answers("c1"), []);
    applyEvent(client, event, { activeChannelId: "c1" });
    applyEvent(client, event, { activeChannelId: "c1" });
    expect(client.getQueryData(botKeys.answers("c1"))).toEqual([answerFrom(wire)]);
  });

  it("says that nobody else sees it", () => {
    renderWithProviders(<PrivateAnswerRow answer={answerFrom(wire)!} />);
    expect(screen.getByRole("article", { name: "Dice answered /roll, only you can see this" })).toHaveTextContent("Only you can see this. You used /roll.");
  });
});

it("sends commands the way the server reads them", async () => {
  const sent: { id: string; name: string; data: unknown }[] = [];
  const client = new CommandClient({ send: (text) => sent.push(JSON.parse(text)) > 0 });
  const socket = messageCommands(client);
  const answer = (result: Record<string, unknown>) => client.handleFrame({ type: "ack", id: sent.at(-1)!.id, result, duplicate: false });

  const invoked = socket.invokeCommand("c1", commands[0]!, { sides: 6 });
  expect(sent[0]).toMatchObject({ name: "command.invoke", data: { channel_id: "c1", bot_id: "bot:1", name: "roll", options: { sides: 6 } } });
  answer({ interaction_id: "i" });
  await invoked;
  const replies = socket.privateAnswers("c1");
  answer({ channel_id: "c1", replies: [{ id: "a", channel_id: "c1", content: "4" }] });
  expect(await replies).toMatchObject([{ id: "a", text: "4" }]);
});

it("marks a bot's message as a bot's, without a profile to open", () => {
  const message = { id: "m", channelId: "c1", authorId: "bot:1", authorName: "Dice", authorAvatarUrl: null, text: "hello", sentAt: "2026-12-31T12:00:00Z", attachments: [], reactions: [], editCount: 0, editedAt: null } as unknown as Message;
  renderWithProviders(<MessageItem message={message} myUserId="u1" onEdit={vi.fn()} onToggleReaction={vi.fn()} />);
  expect(screen.getByText("Bot")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /profile/ })).not.toBeInTheDocument();
});
