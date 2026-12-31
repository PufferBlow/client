import { expect, it } from "vitest";
import { ApiError } from "../../services/api";
import { describeFailure } from "./failure";

it("says why the server refused a message, and that trying again won't help", () => {
  expect(describeFailure(new ApiError(400, "validation.failed", "The files are too large."))).toEqual({ message: "The files are too large.", retryable: false });
});

it("offers another try when the other person's server did not answer", () => {
  const down = "Their server can't be reached right now. Try again in a moment.";
  expect(describeFailure(new ApiError(502, "server.upstream", down))).toEqual({ message: down, retryable: true });
  expect(describeFailure(new ApiError(502, "unknown", "Request failed with status 502")).message).toBe("The message couldn't be sent.");
});
