/** What a bot offers behind `/`, and the answers only the person who asked can see. */

export type OptionType = "string" | "integer" | "number" | "boolean" | "user" | "channel";
const OPTION_TYPES: readonly string[] = ["string", "integer", "number", "boolean", "user", "channel"];

export interface CommandOption {
  name: string;
  type: OptionType;
  description: string;
  required: boolean;
}

export interface SlashCommand {
  botId: string;
  botName: string;
  /** A bot that is not connected can't answer, and the server refuses its commands. */
  online: boolean;
  name: string;
  description: string;
  options: CommandOption[];
}

export interface PrivateAnswer {
  id: string;
  channelId: string;
  botId: string;
  botName: string;
  command: string;
  text: string;
  createdAt: string;
}

export type OptionValue = string | number | boolean;

/** Messages, reactions and commands name a bot as `bot:<id>`. */
export const isBotId = (id: string) => id.startsWith("bot:");

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === "string" ? value : "");

function optionFrom(raw: unknown): CommandOption[] {
  if (!isRecord(raw) || !str(raw.name)) return [];
  // A type this app doesn't know yet is asked for as text: the server checks it either way.
  const type = OPTION_TYPES.includes(str(raw.type)) ? (raw.type as OptionType) : "string";
  return [{ name: str(raw.name), type, description: str(raw.description), required: raw.required !== false }];
}

export function commandsFrom(raw: unknown): SlashCommand[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!isRecord(entry) || !str(entry.bot_id) || !str(entry.name)) return [];
    const options = Array.isArray(entry.options) ? entry.options.flatMap(optionFrom) : [];
    return [{ botId: str(entry.bot_id), botName: str(entry.bot_name) || "Bot", online: entry.online === true, name: str(entry.name), description: str(entry.description), options }];
  });
}

export function answerFrom(raw: unknown): PrivateAnswer | null {
  if (!isRecord(raw) || !str(raw.id) || !str(raw.channel_id)) return null;
  return {
    id: str(raw.id),
    channelId: str(raw.channel_id),
    botId: str(raw.bot_id),
    botName: str(raw.bot_name) || "Bot",
    command: str(raw.command),
    text: str(raw.content),
    createdAt: str(raw.created_at),
  };
}

/** What follows a `/` that is the whole message so far. A slash further in is only text. */
export function findSlashQuery(text: string): string | null {
  return /^\/([A-Za-z0-9_-]{0,32})$/.exec(text)?.[1]?.toLowerCase() ?? null;
}

/** The commands that fit what was typed: best match first, bots that are offline last. */
export function matchCommands(commands: readonly SlashCommand[], query: string): SlashCommand[] {
  const found = commands.filter((c) => c.name.includes(query));
  const rank = (c: SlashCommand) => (c.online ? 0 : 2) + (c.name.startsWith(query) ? 0 : 1);
  return found.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || a.botName.localeCompare(b.botName));
}

/** The command meant by `/name ` once the space is typed; null when no bot, or more than one, has it. */
export function commandTyped(commands: readonly SlashCommand[], text: string): SlashCommand | null {
  const name = /^\/([A-Za-z0-9_-]{1,32})\s$/.exec(text)?.[1]?.toLowerCase();
  const named = commands.filter((c) => c.online && c.name === name);
  return named.length === 1 ? named[0]! : null;
}

/** The typed values as the server wants them, or what is wrong with each. An optional one left empty is left out. */
export function readOptions(options: readonly CommandOption[], typed: Readonly<Record<string, string>>): { values: Record<string, OptionValue>; problems: Record<string, string> } {
  const values: Record<string, OptionValue> = {};
  const problems: Record<string, string> = {};
  for (const { name, type, required } of options) {
    const text = (typed[name] ?? "").trim();
    if (!text) {
      if (required) problems[name] = "Needed";
    } else if (type === "integer") {
      if (/^[+-]?\d+$/.test(text) && Number.isSafeInteger(Number(text))) values[name] = Number(text);
      else problems[name] = "Enter a whole number";
    } else if (type === "number") {
      if (Number.isFinite(Number(text))) values[name] = Number(text);
      else problems[name] = "Enter a number";
    } else values[name] = type === "boolean" ? text === "true" : text;
  }
  return { values, problems };
}

