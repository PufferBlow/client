import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { EmojiPickerPopover } from "../../components/ui/EmojiPickerPopover";
import { listAccounts, renewedToken, type Account } from "../../services/accounts";
import { setActiveAccountId } from "../../services/auth";
import { bearerOfCall, jsonResponse, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { passFor, type StickerPlace } from "./outside";

vi.mock("../../components/ui/EmojiPicker", () => ({ default: () => null }));

const instance = (raw: string) => ({ raw, host: raw, port: 443, protocol: "https" as const, origin: `https://${raw}` });
const account = (id: string, raw: string, over: Partial<Account> = {}): Account => ({
  id,
  username: "sam",
  avatarUrl: null,
  instance: instance(raw),
  snapshot: { authToken: `tok-${raw}`, session: { refreshToken: "r1", authExpiresAt: null, refreshExpiresAt: null, remember: true } },
  ...over,
});
const joined = (raw: string, over: Partial<Account> = {}) => account(`sam@${raw}`, raw, { membership: { homeId: "sam@home.example", handle: "sam@home.example", status: "joined" }, ...over });
const save = (...others: Account[]) => localStorage.setItem("pb_accounts", JSON.stringify([account("sam@home.example", "home.example"), ...others]));

const sticker = (id: string, name: string, filename = "a.png") => ({ sticker_id: id, sticker_url: `/storage/${id}`, filename, display_name: name, alias: null, kind: "sticker", is_active: true });

const yes = { allowed: true, reason: null };
/** Both servers answer the same paths, so the host decides. */
function backend({ kelp = yes as unknown, outside }: { kelp?: unknown; outside?: () => Response } = {}) {
  return routeFetch({
    "GET /api/v1/system/server-info": (url: URL) =>
      jsonResponse({
        server_info: url.host === "kelp.example" ? { server_id: "kelp.example", server_name: "Kelp Forest" } : { server_id: "home.example", server_name: "Tidepool", allowed_sticker_types: ["png", "gif"] },
      }),
    "GET /api/v1/stickers": (url: URL) => jsonResponse({ stickers: url.host === "kelp.example" ? [sticker("k1", "Big wave"), sticker("k2", "Moving", "b.webp")] : [sticker("h1", "Hello")] }),
    "GET /api/v1/stickers/outside": outside ?? (() => jsonResponse({ servers: { "kelp.example": kelp } })),
  });
}

async function open(place: StickerPlace = { channelId: "c1" }) {
  const onSticker = vi.fn();
  const { user } = renderWithProviders(<EmojiPickerPopover x={1} y={1} onSelect={vi.fn()} onSticker={onSticker} stickerPlace={place} onClose={vi.fn()} />);
  await user.click(screen.getByRole("tab", { name: "Stickers" }));
  await screen.findByRole("button", { name: "Hello" });
  return { user, onSticker };
}

beforeEach(() => {
  localStorage.clear();
  signIn("tok", "https://home.example");
  setActiveAccountId("sam@home.example");
  save(joined("kelp.example"));
});

describe("the sticker picker with several servers", () => {
  it("groups them by server, the open one first, and says where a picked one is from", async () => {
    const fetched = backend();
    const { user, onSticker } = await open();
    const wave = await screen.findByRole("button", { name: "Big wave" });
    expect(within(screen.getByRole("tabpanel")).getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual(["Tidepool", "Kelp Forest"]);
    expect(wave).not.toHaveAttribute("aria-disabled");
    await user.click(wave);
    expect(onSticker).toHaveBeenCalledWith(expect.objectContaining({ sticker_id: "k1" }), expect.objectContaining({ host: "kelp.example", name: "Kelp Forest" }));

    const asked = fetched.mock.calls.find(([url]) => String(url).startsWith("https://kelp.example/api/v1/stickers"))!;
    expect(bearerOfCall(asked)).toBe("Bearer tok-kelp.example");
  });

  it.each([
    ["role", "Your role here can't send stickers from other servers."],
    ["channel", "This channel only takes Tidepool's own stickers."],
    ["server", "Tidepool doesn't take stickers from Kelp Forest."],
  ])("greys out a server's stickers and says why (%s)", async (reason, why) => {
    backend({ kelp: { allowed: false, reason } });
    const { user, onSticker } = await open();
    expect(await screen.findByText(why)).toBeInTheDocument();
    const wave = await screen.findByRole("button", { name: "Big wave" });
    expect(wave).toHaveAttribute("aria-disabled", "true");
    await user.click(wave);
    expect(onSticker).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Hello" }));
    expect(onSticker).toHaveBeenCalledOnce();
  });

  it("greys out just the ones of a type this server doesn't take", async () => {
    backend();
    await open();
    expect(await screen.findByRole("button", { name: "Moving" })).toHaveAttribute("title", "Moving. Tidepool doesn't take WEBP stickers.");
    expect(screen.getByRole("button", { name: "Big wave" })).not.toHaveAttribute("aria-disabled");
  });

  it("says when this server is too old to take any", async () => {
    backend({ outside: () => jsonResponse({ detail: "Method Not Allowed" }, 405) });
    await open();
    expect(await screen.findByText(/Tidepool needs an update/)).toBeInTheDocument();
  });

  it("searches every server at once", async () => {
    backend();
    const { user } = await open();
    await screen.findByRole("button", { name: "Big wave" });
    await user.type(screen.getByLabelText("Search stickers"), "wave");
    expect(screen.getByRole("button", { name: "Big wave" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Tidepool" })).not.toBeInTheDocument();
  });

  it("asks about the person in a direct message, and about this server's own if they are on another", async () => {
    const no = { allowed: false, reason: "recipient" };
    const fetched = backend({ outside: () => jsonResponse({ servers: { "home.example": no, "kelp.example": no } }) });
    const { user, onSticker } = await open({ peer: "ada@reef.example", theirHost: "reef.example" });
    expect(await screen.findByText("reef.example doesn't take stickers from Kelp Forest.")).toBeInTheDocument();
    expect(screen.getByText("reef.example doesn't take stickers from Tidepool.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hello" }));
    expect(onSticker).not.toHaveBeenCalled();
    const asked = new URL(String(fetched.mock.calls.find(([url]) => String(url).includes("/stickers/outside"))![0]));
    expect(Object.fromEntries(asked.searchParams)).toMatchObject({ peer: "ada@reef.example", servers: "home.example,kelp.example" });
    expect(asked.searchParams.has("channel_id")).toBe(false);
  });

  it("keeps this server's own when it is too old to take others in direct messages", async () => {
    backend({ outside: () => jsonResponse({ detail: [] }, 422) });
    const { user, onSticker } = await open({ peer: "ada@reef.example", theirHost: "reef.example" });
    expect(await screen.findByText(/Tidepool needs an update/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hello" }));
    expect(onSticker).toHaveBeenCalledOnce();
  });

  it("only offers this server's for a reaction", async () => {
    const fetched = backend();
    renderWithProviders(<EmojiPickerPopover x={1} y={1} onSelect={vi.fn()} onSticker={vi.fn()} onClose={vi.fn()} />).user.click(screen.getByRole("tab", { name: "Stickers" }));
    await screen.findByRole("button", { name: "Hello" });
    expect(within(document.body).queryByRole("heading")).not.toBeInTheDocument();
    expect(fetched.mock.calls.some(([url]) => String(url).includes("kelp.example"))).toBe(false);
  });
});

describe("asking another server", () => {
  const origin = () => ({ account: joined("kelp.example") as never, host: "kelp.example", name: "Kelp Forest" });

  it("gets a pass for the server the sticker is sent on", async () => {
    const fetched = routeFetch({ "POST /api/v1/stickers/k1/pass": { pass: "p.s" } });
    await expect(passFor("k1", origin(), "home.example")).resolves.toBe("p.s");
    expect(String(fetched.mock.calls[0]![0])).toContain("https://kelp.example/");
    expect(JSON.parse(String(fetched.mock.calls[0]![1]!.body))).toEqual({ server: "home.example" });
  });

  it("says when that server is too old", async () => {
    routeFetch({ "POST /api/v1/stickers/k1/pass": () => jsonResponse({ detail: "Not Found" }, 404) });
    await expect(passFor("k1", origin(), "home.example")).rejects.toThrow("Kelp Forest needs an update");
  });

  const soon = { refreshToken: "r1", authExpiresAt: new Date(Date.now() - 1000).toISOString(), refreshExpiresAt: null, remember: true };

  it("renews a saved sign-in that has run out, once, and keeps the new one", async () => {
    save(joined("kelp.example", { snapshot: { authToken: "old", session: soon } }));
    const fetched = routeFetch({ "POST /api/v1/auth/refresh": { auth_token: "new", refresh_token: "r2", auth_token_expire_time: new Date(Date.now() + 900_000).toISOString() } });
    const ask = () => renewedToken({ id: "sam@kelp.example" });
    await expect(Promise.all([ask(), ask()])).resolves.toEqual(["new", "new"]);
    await expect(ask()).resolves.toBe("new");
    expect(fetched).toHaveBeenCalledOnce();
    expect(listAccounts().find((a) => a.id === "sam@kelp.example")?.snapshot?.session.refreshToken).toBe("r2");
    expect(document.cookie).toContain("auth_token=tok"); // the open server's session is left alone
  });

  it("fails as signed out when the sign-in can't be renewed", async () => {
    save(joined("kelp.example", { snapshot: { authToken: "old", session: soon } }));
    routeFetch({ "POST /api/v1/auth/refresh": () => jsonResponse({ detail: "no" }, 401) });
    await expect(renewedToken({ id: "sam@kelp.example" })).rejects.toMatchObject({ status: 401 });
  });
});
