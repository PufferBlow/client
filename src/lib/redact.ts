/**
 * What may be written to a log. The page's logger and the desktop app's log file (`electron/log.ts`) both go through
 * here, so passwords, tokens, recovery codes, call keys, what people wrote and what they searched for stay out of both.
 */

export const MASK = "***";

const SECRET_FIELD = /token|password|secret|authorization|cookie|credential|signature|recovery|(invite|reset|verification)_?code|private_?key/i;
/** What people wrote, and what a call's two sides tell each other (it holds their network addresses). */
const PRIVATE_FIELD = /^(content|text|body|about|bio|email|sdp|candidate)$/i;
const isPrivate = (key: string) => SECRET_FIELD.test(key) || PRIVATE_FIELD.test(key);

const SECRET_PARAM = /([?&;\s"']*(?:auth_token|refresh_token|access_token|token|password)["']?\s*[=:]\s*)[^&\s"',}]+/gi;
/** `bearer.<token>` is how the token travels when the live connection opens. */
const BEARER = /\b(bearer[\s.]+)[A-Za-z0-9._~+/=-]+/gi;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const QUERY_VALUE = /([?&][\w.[\]-]+=)([^&\s"'#)]+)/g;
/** Values that say how a request was made without saying anything private: numbers, yes or no, and ids. */
const HARMLESS_VALUE = /^(-?\d+(\.\d+)?|true|false|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/** Masks tokens and passwords inside a string, and whatever was asked for in a URL (a search, a name). */
export function redactText(text: string): string {
  return text
    .replace(BEARER, `$1${MASK}`)
    .replace(SECRET_PARAM, `$1${MASK}`)
    .replace(JWT, MASK)
    .replace(QUERY_VALUE, (_match, name: string, value: string) => name + (HARMLESS_VALUE.test(value) ? value : MASK));
}

/** An error's message. One about unreadable JSON quotes the JSON, which can be anything the server sent. */
export function errorMessage(error: Error): string {
  return redactText(error instanceof SyntaxError ? error.message.replace(/"[\s\S]*"(\.\.\.)?/, `"${MASK}"`) : error.message);
}

/** A copy of `value` safe to print: private fields masked, long strings and deep nesting cut short. */
export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return redactText(value.length > 500 ? `${value.slice(0, 500)}…` : value);
  if (value instanceof Error) return { name: value.name, message: errorMessage(value) };
  if (value === null || typeof value !== "object") return value;
  if (value instanceof FormData) return "[FormData]";
  if (depth >= 4) return Array.isArray(value) ? "[Array]" : "[Object]";
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redact(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    // Whether there is a token is worth knowing, and gives nothing away.
    const says = typeof field === "boolean" || field === null || field === undefined;
    out[key] = !says && isPrivate(key) ? MASK : redact(field, depth + 1);
  }
  return out;
}

/** Where an error came from: its stack without the first line, which repeats the message. */
function stackOf(error: Error): string {
  const frames = (error.stack ?? "").split("\n").filter((line) => /^\s*at |@.*:\d+:\d+$/.test(line));
  return frames.slice(0, 12).map((line) => `\n${redactText(line.trim())}`).join("");
}

/** One event as plain text for the log file: the message, its data as JSON, and where an error came from. */
export function toLogText(message: string, data: unknown[], withStack: boolean): string {
  let text = redactText(String(message));
  let stacks = "";
  for (const item of data) {
    if (item === undefined) continue;
    if (item instanceof Error) {
      text += ` | ${item.name}: ${errorMessage(item)}`;
      if (withStack) stacks += stackOf(item);
    } else {
      try {
        text += ` ${JSON.stringify(redact(item))}`;
      } catch {
        text += " [unprintable]";
      }
    }
  }
  return text + stacks;
}
