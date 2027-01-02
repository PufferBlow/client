import { readableTimes } from "../../lib/readableTimes";
import { ApiError } from "../../services/api";
import { EncryptionError } from "../dms/crypto/session";
import { UncleanableFile } from "../dms/crypto/metadata";
import { CommandError } from "../realtime/commands";

const FAILURE_COPY: Record<string, string> = {
  RATE_LIMITED: "You're sending too fast. Try again in a moment.",
  NOT_CONNECTED: "Not connected. Check your connection and retry.",
  DISCONNECTED: "The connection dropped. Retry to send it.",
  TIMEOUT: "The server didn't answer. Retry to send it.",
};

/** Why a message could not be sent, for its row, and whether sending it again may help. */
export function describeFailure(error: unknown): { message: string; retryable: boolean } {
  // Over the socket slow mode is a rate limit like any other, but its message says how long is left.
  if (error instanceof Error && error.message.startsWith("Slow mode")) return { message: error.message, retryable: true };
  // It may not be sent as things are: say why. Once that is settled, sending it again works.
  if (error instanceof EncryptionError) return { message: error.message, retryable: true };
  if (error instanceof UncleanableFile) return { message: error.message, retryable: false };
  if (error instanceof CommandError) {
    return { message: FAILURE_COPY[error.code] ?? readableTimes(error.message), retryable: error.retryable };
  }
  if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 409 && error.status !== 429) {
    // The instance refused it (too large, not allowed...): say why; retrying won't help.
    return { message: readableTimes(error.message) || "The message couldn't be sent.", retryable: false };
  }
  // The other person's server did not answer: ours says so in words (a proxy in front of it does not).
  if (error instanceof ApiError && error.status === 502 && error.code !== "unknown") return { message: readableTimes(error.message), retryable: true };
  return { message: "The message couldn't be sent.", retryable: true };
}
