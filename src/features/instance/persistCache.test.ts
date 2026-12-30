import { beforeEach, describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { signIn } from "../../test/helpers";
import { accountIdFor, setActiveAccountId } from "../../services/auth";
import { getStoredInstance } from "../../services/instance";
import { removeCache, restoreCache, saveCache } from "./persistCache";

const message = (id: string, extra: object = {}) => ({ id, text: id, ...extra });
const history = (...messages: object[]) => ({ pages: [{ messages, nextCursor: null }], pageParams: [null] });

function loaded(): QueryClient {
  const client = new QueryClient();
  client.setQueryData(["profile"], { user_id: "me", username: "ada" });
  client.setQueryData(["channels", "list"], [{ channel_id: "c1" }]);
  client.setQueryData(["messages", "c1"], history(message("m1"), message("m2", { status: "pending" })));
  client.setQueryData(["messages", "dm-1"], history(message("secret")));
  client.setQueryData(["dms", "conversations"], [{ lastMessagePreview: "secret" }]);
  return client;
}

let account: string;

beforeEach(() => {
  signIn("tok");
  account = accountIdFor("ada", getStoredInstance()!);
  setActiveAccountId(account);
});

describe("the last view on disk", () => {
  it("comes back marked for refetching", () => {
    saveCache(loaded());
    const next = new QueryClient();

    expect(restoreCache(next)).toBe(true);
    expect(next.getQueryData(["channels", "list"])).toEqual([{ channel_id: "c1" }]);
    expect(next.getQueryState(["messages", "c1"])?.isInvalidated).toBe(true);
  });

  it("never writes direct messages or a message still being sent", () => {
    saveCache(loaded());
    const stored = localStorage.getItem(`pb_cache:${account}`)!;
    expect(stored).toContain("m1");
    expect(stored).not.toContain("m2");
    expect(stored).not.toContain("secret");
  });

  it("does not save one account's data under another", () => {
    setActiveAccountId("bob@localhost:7575");
    saveCache(loaded());
    expect(localStorage.getItem("pb_cache:bob@localhost:7575")).toBeNull();
  });

  it("is gone once removed", () => {
    saveCache(loaded());
    removeCache(account);
    expect(restoreCache(new QueryClient())).toBe(false);
  });
});
