import { describe, expect, it } from "vitest";
import { groupMessages } from "../messages/grouping";
import type { Message } from "../messages/types";
import { answerFrom, commandsFrom, commandTyped, findSlashQuery, matchCommands, readOptions, type PrivateAnswer } from "./slash";
import { withAnswers } from "./timeline";

const wire = (name: string, more: object = {}) => ({ bot_id: "bot:1", bot_name: "Dice", online: true, name, description: "", options: [], ...more });

describe("reading what the server lists", () => {
  it("keeps what it understands and drops the rest", () => {
    const [roll, ...rest] = commandsFrom([wire("roll", { options: [{ name: "sides", type: "integer" }, { name: "mood", type: "colour", required: false }, { type: "string" }] }), { name: "no-bot" }, null]);
    expect(rest).toEqual([]);
    expect(roll!.options).toEqual([
      { name: "sides", type: "integer", description: "", required: true },
      { name: "mood", type: "string", description: "", required: false },
    ]);
    expect(commandsFrom(undefined)).toEqual([]);
    expect(answerFrom({ id: "a" })).toBeNull();
  });
});

describe("typing a command", () => {
  const commands = commandsFrom([wire("scroll"), wire("roll", { online: false }), wire("rollcall"), wire("echo"), wire("echo", { bot_id: "bot:2", bot_name: "Other" })]);

  it("is only a command when it starts the message", () => {
    expect(findSlashQuery("/")).toBe("");
    expect(findSlashQuery("/Ro")).toBe("ro");
    expect(findSlashQuery("see /ro")).toBeNull();
    expect(findSlashQuery("/ro ll")).toBeNull();
    expect(findSlashQuery("/etc/hosts")).toBeNull();
  });

  it("lists the best match first and offline bots last", () => {
    expect(matchCommands(commands, "roll").map((c) => c.name)).toEqual(["rollcall", "scroll", "roll"]);
  });

  it("picks by its full name and a space, unless two bots have it or it is offline", () => {
    expect(commandTyped(commands, "/scroll ")?.name).toBe("scroll");
    expect(commandTyped(commands, "/scroll")).toBeNull();
    expect(commandTyped(commands, "/echo ")).toBeNull();
    expect(commandTyped(commands, "/roll ")).toBeNull();
  });
});

describe("the values of a command", () => {
  const options = commandsFrom([
    wire("x", { options: [{ name: "n", type: "integer" }, { name: "f", type: "number", required: false }, { name: "b", type: "boolean", required: false }, { name: "t", type: "string", required: false }] }),
  ])[0]!.options;

  it("are sent as their own type, without the empty ones", () => {
    expect(readOptions(options, { n: " 6 ", f: "1.5", b: "false", t: " " })).toEqual({ values: { n: 6, f: 1.5, b: false }, problems: {} });
  });

  it("are checked before they are sent", () => {
    expect(readOptions(options, { f: "x" }).problems).toEqual({ n: "Needed", f: "Enter a number" });
    expect(readOptions(options, { n: "1.5" }).problems).toEqual({ n: "Enter a whole number" });
  });
});

describe("private answers among the messages", () => {
  const message = (id: string, sentAt: string) => ({ id, channelId: "c", authorId: "u", authorName: "ada", text: id, sentAt, attachments: [], reactions: [], editCount: 0 }) as unknown as Message;
  const answer = (id: string, createdAt: string): PrivateAnswer => ({ id, channelId: "c", botId: "bot:1", botName: "Dice", command: "roll", text: "4", createdAt });
  const rows = groupMessages([message("m1", "2026-12-30T12:00:00Z"), message("m2", "2026-12-30T12:01:00Z")]);
  const order = (answers: PrivateAnswer[], hasOlder = false) => withAnswers(rows, answers, hasOlder).map((r) => (r.kind === "answer" ? r.answer.id : r.message.id));

  it("stand where they were given, and the next message shows its author again", () => {
    const merged = withAnswers(rows, [answer("a", "2026-12-30T12:00:30Z")], false);
    expect(merged.map((r) => (r.kind === "answer" ? "answer" : [r.message.id, r.startsGroup]))).toEqual([["m1", true], "answer", ["m2", true]]);
  });

  it("from before what is loaded wait for the older messages", () => {
    const early = answer("early", "2026-12-29T12:00:00Z");
    expect(order([early], true)).toEqual(["m1", "m2"]);
    expect(order([early])).toEqual(["early", "m1", "m2"]);
  });

  it("carry the date line when they are the first of a day", () => {
    const merged = withAnswers(rows, [answer("late", "2027-01-02T12:00:00Z")], false);
    expect(merged.at(-1)).toMatchObject({ kind: "answer", startsDay: true });
  });

  it("show in a channel with no messages", () => {
    expect(withAnswers([], [answer("a", "2026-12-30T12:00:00Z")], false)).toHaveLength(1);
  });
});
