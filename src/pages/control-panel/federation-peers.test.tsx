import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { jsonResponse, requestLog, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { ControlPanelPage } from "./ControlPanelPage";
import type { Delivery } from "../../features/federation/deliveries";
import { type FederationMode, type Peer, type PeerStatus, parseHostList, peerHost } from "../../features/federation/peers";

beforeEach(() => signIn("tok"));

const owner = {
  user_id: "me",
  username: "ada",
  about: null,
  status: "online",
  accent_color: null,
  avatar_url: null,
  origin_server: "localhost:7575",
  roles_ids: ["owner"],
};

const STATUS_DEFAULTS = {
  federating: { media: true, voice: true, discover: true },
  limited: { media: false, voice: true, discover: false },
  pending: { media: false, voice: false, discover: false },
  blocked: { media: false, voice: false, discover: false },
};

const REASONS = ["spam", "harassment", "other"];
const peer = (host: string, status: PeerStatus, over: Partial<Peer> = {}): Peer => ({
  host,
  status,
  policy: STATUS_DEFAULTS[status],
  software: null,
  version: null,
  users: null,
  follows: 0,
  last_activity: null,
  last_delivery_at: null,
  last_delivery_ok: null,
  latency_ms: null,
  ...over,
});

/** A federation backend that keeps its peers, so a change on screen is answered by what the server would now say. */
function backend(initial: Peer[] = [peer("mesh.garden", "federating", { follows: 2, software: "pufferblow", version: "1.2", users: 40, latency_ms: 88 }), peer("kiln.social", "pending"), peer("noise.example", "blocked")]) {
  const state = { mode: "open" as FederationMode, peers: initial, sharing: "private" as string | undefined, adopted: [] as unknown[] };
  const counts = () => Object.fromEntries((["federating", "pending", "limited", "blocked"] as const).map((s) => [s, state.peers.filter((p) => p.status === s).length]));
  const hostOf = (url: URL) => decodeURIComponent(url.pathname.split("/")[5]!);
  const find = (host: string) => state.peers.find((p) => p.host === host);
  const bodyOf = (init: RequestInit) => JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>;

  const fetchMock = routeFetch({
    "POST /api/v1/users/profile": { user_data: owner },
    "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "Switchyard", version: "0.9.2", avatar_url: null, banner_url: null } },
    "GET /api/v1/channels/read-history": { unread_counts: {} },
    "POST /api/v1/channels/list/": { channels: [] },
    "GET /api/v1/users/list": { users: [owner] },
    "GET /api/v1/federation/deliveries": { counts: {}, deliveries: [] },
    "GET /api/v1/federation/peers": () => jsonResponse({ mode: state.mode, modes: ["open", "allowlist", "closed"], counts: counts(), block_reasons: REASONS, blocklist_sharing: state.sharing, peers: state.peers }),
    "PUT /api/v1/federation/blocklist-sharing": (_url: URL, init: RequestInit) => {
      state.sharing = bodyOf(init).sharing as string;
      return jsonResponse({ sharing: state.sharing });
    },
    "GET /api/v1/federation/peers/friend.example/blocklist": () =>
      jsonResponse({
        host: "friend.example",
        blocks: [
          { host: "noise.example", reasons: ["spam"], blocked_at: null },
          { host: "bad.example", reasons: ["spam", "harassment"], blocked_at: null },
          { host: "odd.example", reasons: [], blocked_at: null },
          { host: "left.example", reasons: ["spam"], blocked_at: null },
        ],
      }),
    "GET /api/v1/federation/peers/shy.example/blocklist": () => jsonResponse({ error_code: "resource.not_found", user_message: "That doesn't exist anymore." }, 404),
    "POST /api/v1/federation/peers/adopt": (_url: URL, init: RequestInit) => {
      const { source, blocks } = bodyOf(init) as { source: string; blocks: { host: string; reasons: string[] }[] };
      state.adopted.push({ source, blocks });
      for (const { host, reasons } of blocks) state.peers.push(peer(host, "blocked", { block_reasons: reasons, adopted_from: source }));
      return jsonResponse({ added: blocks.map((b) => b.host), skipped: [] });
    },
    "PUT /api/v1/federation/mode": (_url: URL, init: RequestInit) => {
      state.mode = bodyOf(init).mode as FederationMode;
      return jsonResponse({ mode: state.mode });
    },
    "POST /api/v1/federation/peers": (_url: URL, init: RequestInit) => {
      const { host, status, reasons } = bodyOf(init) as { host: string; status: PeerStatus; reasons?: string[] };
      if (status === "blocked" && !reasons?.length) return noReason();
      if (find(host)) return jsonResponse({ error_code: "resource.conflict", message: `${host} is already a peer.` }, 409);
      state.peers = [...state.peers, peer(host, status, { block_reasons: reasons })];
      return jsonResponse({ peer: find(host) }, 201);
    },
    "PUT /api/v1/federation/peers/mesh.garden/status": (url: URL, init: RequestInit) => setStatus(hostOf(url), init),
    "PUT /api/v1/federation/peers/kiln.social/status": (url: URL, init: RequestInit) => setStatus(hostOf(url), init),
    "PUT /api/v1/federation/peers/noise.example/status": (url: URL, init: RequestInit) => setStatus(hostOf(url), init),
    "PUT /api/v1/federation/peers/mesh.garden/policy": (url: URL, init: RequestInit) => {
      const target = find(hostOf(url))!;
      target.policy = { ...target.policy, ...(bodyOf(init).policy as object) };
      return jsonResponse({ peer: target });
    },
    "DELETE /api/v1/federation/peers/mesh.garden": () => {
      state.peers = state.peers.filter((p) => p.host !== "mesh.garden");
      return jsonResponse({ removed: true });
    },
    "POST /api/v1/federation/peers/mesh.garden/refresh": () => jsonResponse({ found: true, peer: find("mesh.garden") }),
    "POST /api/v1/federation/peers/import": (_url: URL, init: RequestInit) => {
      const { hosts, reasons } = bodyOf(init) as { hosts: string[]; reasons?: string[] };
      if (!reasons?.length) return noReason();
      const added = hosts.filter((h) => /^[a-z.]+\.[a-z]+$/.test(h) && !find(h));
      state.peers = [...state.peers, ...added.map((h) => peer(h, "blocked"))];
      return jsonResponse({ added, skipped: hosts.filter((h) => find(h) && !added.includes(h)), invalid: hosts.filter((h) => !/^[a-z.]+\.[a-z]+$/.test(h)) });
    },
  });

  function setStatus(host: string, init: RequestInit) {
    const target = find(host)!;
    const { status, reasons, note } = bodyOf(init) as { status: PeerStatus; reasons?: string[]; note?: string };
    if (status === "blocked" && !reasons?.length) return noReason();
    Object.assign(target, { status, block_reasons: status === "blocked" ? reasons : null, block_note: note ?? null });
    target.policy = STATUS_DEFAULTS[target.status];
    return jsonResponse({ peer: target });
  }

  return { state, fetchMock };
}

const noReason = () => jsonResponse({ error_code: "validation.field_range", message: "Say why." }, 422);
/** Gives a reason in the dialog that asks for one. */
const sayWhy = async (user: ReturnType<typeof renderPanel>["user"], reason = "Spam") => {
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByRole("button", { name: "Block" })).toBeDisabled();
  await user.click(dialog.getByRole("checkbox", { name: reason }));
  await user.click(dialog.getByRole("button", { name: "Block" }));
};

const renderPanel = (section: string) => renderWithProviders(<ControlPanelPage />, { route: `/control-panel/${section}`, path: "/control-panel/:section?" });
const peersRegion = async () => within(await screen.findByRole("region", { name: "Peers" }));
const details = () => within(screen.getByRole("complementary", { name: "Peer details" }));

describe("the Peers page", () => {
  it("counts peers by status from the server", async () => {
    backend();
    renderPanel("peers");
    const section = await peersRegion();

    expect(await section.findByRole("button", { name: "Federating: 1" })).toBeInTheDocument();
    for (const status of ["Pending", "Blocked"]) expect(section.getByRole("button", { name: `${status}: 1` })).toBeInTheDocument();
    expect(section.getByRole("button", { name: "Limited: 0" })).toBeInTheDocument();
  });

  it("lists peers and shows the selected one's details, with what it said about itself", async () => {
    backend();
    const { user } = renderPanel("peers");
    const section = await peersRegion();

    await user.click(await section.findByRole("button", { name: /mesh\.garden/ }));

    expect(details().getByText("pufferblow 1.2 · 40 users")).toBeInTheDocument();
    expect(details().getByText("88 ms")).toBeInTheDocument();
    expect(details().getByRole("switch", { name: "Media" })).toHaveAttribute("aria-checked", "true");
  });

  it("filters by status and says when nothing has it", async () => {
    backend();
    const { user } = renderPanel("peers");
    const section = await peersRegion();
    await section.findByText("mesh.garden");

    await user.click(section.getByRole("button", { name: "Pending: 1" }));
    expect(section.queryByText("mesh.garden")).not.toBeInTheDocument();
    expect(section.getByText("kiln.social")).toBeInTheDocument();

    await user.click(section.getByRole("button", { name: "Pending: 1" }));
    await user.click(section.getByRole("button", { name: "Limited: 0" }));
    expect(section.getByText("Nothing is limited")).toBeInTheDocument();
  });

  it("changes the federation mode on the server", async () => {
    const { state } = backend();
    const { user } = renderPanel("peers");
    const section = await peersRegion();

    const modes = within(await section.findByRole("group", { name: "Federation mode" }));
    expect(modes.getByRole("button", { name: "Open" })).toHaveAttribute("aria-pressed", "true");
    await user.click(modes.getByRole("button", { name: "Allowlist" }));

    expect(await modes.findByRole("button", { name: "Allowlist", pressed: true })).toBeInTheDocument();
    expect(state.mode).toBe("allowlist");
    expect(section.getByText(/Only instances you approve/)).toBeInTheDocument();
  });

  it("blocks a peer and shows the switches locked", async () => {
    const { state } = backend();
    const { user } = renderPanel("peers");
    const section = await peersRegion();
    await user.click(await section.findByRole("button", { name: /mesh\.garden/ }));

    await user.click(details().getByRole("button", { name: "Block" }));
    await sayWhy(user);

    expect(details().getByRole("button", { name: "Remove" })).toBeDisabled();
    expect(details().getByText("Spam")).toBeInTheDocument();
    expect(await section.findByRole("button", { name: "Blocked: 2" })).toBeInTheDocument();
    expect(state.peers.find((p) => p.host === "mesh.garden")!.status).toBe("blocked");
    expect(details().getByRole("switch", { name: "Media" })).toBeDisabled();
    expect(details().queryByRole("button", { name: "Block" })).not.toBeInTheDocument();
    expect(details().getByRole("button", { name: "Accept" })).toBeInTheDocument();
  });

  it("limits a peer, then flips one switch by hand", async () => {
    const { state } = backend();
    const { user } = renderPanel("peers");
    const section = await peersRegion();
    await user.click(await section.findByRole("button", { name: /mesh\.garden/ }));

    await user.click(details().getByRole("button", { name: "Limit" }));
    await section.findByRole("button", { name: "Limited: 1" });
    expect(details().getByRole("switch", { name: "Media" })).toHaveAttribute("aria-checked", "false");

    await user.click(details().getByRole("switch", { name: "Media" }));
    expect(await details().findByRole("switch", { name: "Media", checked: true })).toBeInTheDocument();
    expect(state.peers.find((p) => p.host === "mesh.garden")!.policy.media).toBe(true);
  });

  it("accepts a pending peer, checks one now, and removes one", async () => {
    const { state, fetchMock } = backend();
    const { user } = renderPanel("peers");
    const section = await peersRegion();

    await user.click(await section.findByRole("button", { name: /kiln\.social/ }));
    await user.click(details().getByRole("button", { name: "Accept" }));
    await section.findByRole("button", { name: "Federating: 2" });
    expect(state.peers.find((p) => p.host === "kiln.social")!.status).toBe("federating");

    await user.click(section.getByRole("button", { name: /mesh\.garden/ }));
    await user.click(details().getByRole("button", { name: "Check now" }));
    await user.click(details().getByRole("button", { name: "Remove" }));
    await section.findByRole("button", { name: "Federating: 1" });
    expect(requestLog(fetchMock)).toEqual(expect.arrayContaining(["POST /api/v1/federation/peers/mesh.garden/refresh", "DELETE /api/v1/federation/peers/mesh.garden"]));
  });

  it("adds a peer by hand, and shows the server's reason when it is already one", async () => {
    const { state } = backend();
    const { user } = renderPanel("peers");
    const section = await peersRegion();

    await user.type(await section.findByLabelText("Instance to add"), "fresh.example");
    await user.click(section.getByRole("button", { name: "Add peer" }));
    await section.findByRole("button", { name: "Federating: 2" });
    expect(state.peers.some((p) => p.host === "fresh.example")).toBe(true);

    await user.type(section.getByLabelText("Instance to add"), "fresh.example");
    await user.click(section.getByRole("button", { name: "Add peer" }));
    expect(await section.findByRole("alert")).toHaveTextContent(/already a peer/);
  });

  it("explains an instance with no peers", async () => {
    backend([]);
    renderPanel("peers");
    expect(await screen.findByText("No peers yet")).toBeInTheDocument();
  });

  it("shows an error with retry when the peers cannot be read", async () => {
    routeFetch({
      "POST /api/v1/users/profile": { user_data: owner },
      "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "S", version: "1", avatar_url: null, banner_url: null } },
      "GET /api/v1/channels/read-history": { unread_counts: {} },
      "POST /api/v1/channels/list/": { channels: [] },
      "GET /api/v1/users/list": { users: [owner] },
      "GET /api/v1/federation/peers": jsonResponse({ error_code: "auth.forbidden", message: "Admins only." }, 403),
    });
    renderPanel("peers");
    expect(await screen.findByText("Couldn't load peers")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again|retry/i })).toBeInTheDocument();
  });
});

describe("the Peers page in a window too narrow for the details beside the list", () => {
  beforeEach(() => vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })));
  afterEach(() => vi.unstubAllGlobals());

  it("opens a picked peer's details in a dialog, where it can be blocked", async () => {
    const { state } = backend();
    const { user } = renderPanel("peers");
    const section = await peersRegion();
    const row = await section.findByRole("button", { name: /mesh\.garden/ });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(row);
    await user.click(within(await screen.findByRole("dialog", { name: "mesh.garden" })).getByRole("button", { name: "Block" }));
    await screen.findByRole("dialog", { name: "Block mesh.garden?" });
    await sayWhy(user);

    const dialog = within(await screen.findByRole("dialog", { name: "mesh.garden" }));
    expect(await dialog.findByText("Blocked")).toBeInTheDocument();
    expect(state.peers.find((p) => p.host === "mesh.garden")!.status).toBe("blocked");

    await user.click(dialog.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("the delivery queue", () => {
  const delivery = (over: Partial<Delivery> = {}): Delivery => ({
    activity_type: "Create",
    inbox_url: "https://mesh.garden/ap/inbox",
    status: "delivered",
    attempts: 1,
    last_error: null,
    created_at: new Date(Date.now() - 120_000).toISOString(),
    next_attempt_at: null,
    ...over,
  });
  const rows = [
    delivery(),
    delivery({ activity_type: "Follow", inbox_url: "https://kiln.social/ap/inbox", status: "failed", attempts: 8, last_error: "HTTP 404" }),
  ];

  function deliveries(all: Delivery[] | Response) {
    return routeFetch({
      "POST /api/v1/users/profile": { user_data: owner },
      "GET /api/v1/system/server-info": { server_info: { server_id: "x", server_name: "S", version: "1", avatar_url: null, banner_url: null } },
      "GET /api/v1/channels/read-history": { unread_counts: {} },
      "POST /api/v1/channels/list/": { channels: [] },
      "GET /api/v1/users/list": { users: [owner] },
      "GET /api/v1/federation/peers": { mode: "open", counts: {}, peers: [] },
      "GET /api/v1/federation/deliveries": (url: URL) => {
        if (all instanceof Response) return all.clone();
        const status = url.searchParams.get("status");
        return jsonResponse({ counts: { delivered: 1, failed: 1 }, deliveries: all.filter((d) => !status || d.status === status) });
      },
    });
  }

  const panel = async () => within(await screen.findByRole("region", { name: "Deliveries" }));

  it("lists what was sent, with where it went and why it failed", async () => {
    deliveries(rows);
    renderPanel("peers?show=deliveries");
    const section = await panel();

    expect(await section.findByRole("row", { name: /Follow.*kiln\.social.*Failed.*HTTP 404.*8/ })).toBeInTheDocument();
    expect(section.getByRole("row", { name: /Create.*mesh\.garden.*Delivered/ })).toBeInTheDocument();
    expect(section.getByRole("button", { name: "Pending: 0" })).toBeInTheDocument();
  });

  it("asks the server for one status, and says when nothing has it", async () => {
    deliveries(rows);
    const { user } = renderPanel("peers?show=deliveries");
    const section = await panel();

    await user.click(await section.findByRole("button", { name: "Failed: 1" }));
    await waitFor(() => expect(section.queryByText("mesh.garden")).not.toBeInTheDocument());
    expect(section.getByText("kiln.social")).toBeInTheDocument();

    await user.click(section.getByRole("button", { name: "Pending: 0" }));
    expect(await section.findByText("Nothing is pending")).toBeInTheDocument();
  });

  it("has its own tab, which says how many failed", async () => {
    deliveries(rows);
    const { user } = renderPanel("peers");
    await peersRegion();
    expect(screen.queryByRole("region", { name: "Deliveries" })).not.toBeInTheDocument();

    await user.click(await screen.findByRole("tab", { name: /Deliveries\s*1 failed/ }));
    expect(await (await panel()).findByText("kiln.social")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Peers" })).not.toBeInTheDocument();
  });

  it("says when nothing has been sent", async () => {
    deliveries([]);
    renderPanel("peers?show=deliveries");
    expect(await (await panel()).findByText("Nothing sent yet")).toBeInTheDocument();
  });

  it("keeps the peers usable when the queue cannot be read", async () => {
    deliveries(jsonResponse({ error_code: "resource.not_found", message: "Not found." }, 404));
    const { user } = renderPanel("peers?show=deliveries");

    expect(await (await panel()).findByText("Couldn't load deliveries")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Peers" }));
    expect(await screen.findByText("No peers yet")).toBeInTheDocument();
  });
});

describe("the Blocklist page", () => {
  it("lists blocked instances and lets one back in as Pending", async () => {
    const { state } = backend();
    const { user } = renderPanel("blocklist");

    const section = within(await screen.findByRole("region", { name: "Blocked instances" }));
    expect(await section.findByText("noise.example")).toBeInTheDocument();
    expect(section.queryByText("mesh.garden")).not.toBeInTheDocument();

    await user.click(section.getByRole("button", { name: "Unblock noise.example" }));

    expect(await section.findByText("Nobody is blocked")).toBeInTheDocument();
    expect(state.peers.find((p) => p.host === "noise.example")!.status).toBe("pending");
  });

  it("blocks a host that is new, and one that is already a peer", async () => {
    const { state } = backend();
    const { user } = renderPanel("blocklist");
    const section = within(await screen.findByRole("region", { name: "Blocked instances" }));

    await user.type(await section.findByLabelText("Instance to block"), "spam.example");
    await user.click(section.getByRole("button", { name: "Block" }));
    await sayWhy(user);
    expect(await section.findByText("spam.example")).toBeInTheDocument();

    await user.type(section.getByLabelText("Instance to block"), "mesh.garden");
    await user.click(section.getByRole("button", { name: "Block" }));
    await sayWhy(user);
    expect(await section.findByText("mesh.garden")).toBeInTheDocument();
    expect(state.peers.find((p) => p.host === "mesh.garden")!.status).toBe("blocked");
  });

  it("switches an existing peer to blocked when it is typed as a URL", async () => {
    const { state } = backend();
    const { user } = renderPanel("blocklist");
    const section = within(await screen.findByRole("region", { name: "Blocked instances" }));

    await user.type(await section.findByLabelText("Instance to block"), "HTTPS://Mesh.Garden/about");
    await user.click(section.getByRole("button", { name: "Block" }));
    await sayWhy(user);
    expect(await section.findByText("mesh.garden")).toBeInTheDocument();
    expect(section.queryByRole("alert")).not.toBeInTheDocument();
    expect(state.peers.find((p) => p.host === "mesh.garden")!.status).toBe("blocked");
  });

  it("imports a list and reports what was added, skipped and not valid", async () => {
    const { state } = backend();
    const { user } = renderPanel("blocklist");
    const aside = within(await screen.findByRole("complementary", { name: "Import a list" }));

    await user.type(aside.getByLabelText("Hosts to block"), "a.example, b.example noise.example{Enter}bad");
    expect(aside.getByText(/4 hosts to block/)).toBeInTheDocument();
    await user.click(aside.getByRole("button", { name: "Import" }));
    await sayWhy(user);

    expect(await aside.findByRole("status")).toHaveTextContent(/Blocked 2, skipped 1 already known, 1 not valid \(bad\)/);
    expect(state.peers.filter((p) => p.status === "blocked").map((p) => p.host)).toEqual(expect.arrayContaining(["a.example", "b.example"]));
  });
});

it("wants a note with a block for something else", async () => {
  const { state } = backend();
  const { user } = renderPanel("blocklist");
  await user.type(await screen.findByLabelText("Instance to block"), "mesh.garden{Enter}");
  const dialog = within(await screen.findByRole("dialog", { name: "Block mesh.garden?" }));
  await user.click(dialog.getByRole("checkbox", { name: "Something else" }));
  expect(dialog.getByRole("button", { name: "Block" })).toBeDisabled();
  await user.type(dialog.getByRole("textbox"), "Sells our posts");
  await user.click(dialog.getByRole("button", { name: "Block" }));
  expect(await screen.findByText("Something else · Sells our posts")).toBeInTheDocument();
  expect(state.peers.find((p) => p.host === "mesh.garden")).toMatchObject({ status: "blocked", block_note: "Sells our posts" });
});

describe("peerHost", () => {
  it("reduces a URL or a capitalised host to the bare host", () => {
    expect(peerHost(" https://User@Mesh.Garden:8443/a?b#c ")).toBe("mesh.garden:8443");
    expect(peerHost("noise.example")).toBe("noise.example");
  });
});

describe("parseHostList", () => {
  it("splits on lines, commas and spaces, and drops comments and blanks", () => {
    expect(parseHostList("a.example\n\n b.example, c.example\n#d.example\ne.example")).toEqual(["a.example", "b.example", "c.example", "e.example"]);
  });
});

describe("sharing block lists", () => {
  const view = async (user: ReturnType<typeof renderPanel>["user"], host: string) => {
    const section = within(await screen.findByRole("region", { name: "Another instance's list" }));
    await user.type(section.getByLabelText("Instance whose list to view"), `${host}{Enter}`);
    return section;
  };

  it("changes who can see your list", async () => {
    const { state } = backend();
    const { user } = renderPanel("blocklist");
    const section = within(await screen.findByRole("region", { name: "Who can see your list" }));
    expect(section.getByRole("radio", { name: "Only you" })).toBeChecked();

    await user.click(section.getByRole("radio", { name: "Federated" }));

    expect(await section.findByText(/Instances you federate with can read it/)).toBeInTheDocument();
    expect(state.sharing).toBe("federating");
  });

  it("blocks only what is ticked from another instance's list, after asking", async () => {
    const { state } = backend();
    const { user } = renderPanel("blocklist");
    const section = await view(user, "https://Friend.example");

    expect(await section.findByRole("checkbox", { name: "noise.example" })).toBeDisabled();
    expect(section.getByRole("checkbox", { name: "bad.example" })).not.toBeChecked();
    expect(section.getByRole("button", { name: "Block ticked" })).toBeDisabled();

    await user.click(section.getByRole("checkbox", { name: "bad.example" }));
    await user.click(section.getByRole("checkbox", { name: "odd.example" }));
    await user.click(section.getByRole("button", { name: "Block ticked" }));
    expect(state.adopted).toEqual([]);
    await user.click(within(await screen.findByRole("dialog", { name: "Block 2 instances?" })).getByRole("button", { name: "Block" }));

    expect(await section.findByRole("status")).toHaveTextContent("Blocked 2 instances.");
    expect(state.adopted).toEqual([
      { source: "friend.example", blocks: [{ host: "bad.example", reasons: ["spam", "harassment"] }, { host: "odd.example", reasons: ["other"] }] },
    ]);
    await waitFor(() => expect(section.getByRole("checkbox", { name: "bad.example" })).toBeDisabled());
    expect(await screen.findByText(/Spam, Harassment .*from friend\.example/)).toBeInTheDocument();
  });

  it("says when a list is not shown", async () => {
    backend();
    const { user } = renderPanel("blocklist");
    const section = await view(user, "shy.example");

    expect(await section.findByRole("alert")).toHaveTextContent("shy.example does not show you its block list.");
  });

  it("offers neither on a server that cannot share lists", async () => {
    const { state } = backend();
    state.sharing = undefined;
    renderPanel("blocklist");

    expect(await screen.findByRole("region", { name: "Blocked instances" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Who can see your list" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Another instance's list" })).not.toBeInTheDocument();
  });
});
