import { beforeEach, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { jsonResponse, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { changesShown, notesOf, sentenceOf } from "../../features/admin/auditWords";
import type { AuditLogEntry } from "../../features/admin/auditLog";
import type { Member } from "../../features/admin/members";
import type { UserProfile } from "../../features/users/types";
import { CommunitySection } from "./CommunitySection";
import { actionsFor } from "./members/actions";

beforeEach(() => signIn("tok"));

const off = { enabled: false, name: "community", address: "community@reef.example", followers: 3, join_mode: "request" };

it("turns the community address on, and says what following it does", async () => {
  let state = off;
  routeFetch({
    "GET /api/v1/federation/community": () => jsonResponse(state),
    "PUT /api/v1/federation/community": (_url: URL, init: RequestInit) => {
      const change = JSON.parse(String(init.body)) as Partial<typeof off>;
      if (change.name === "ada") return jsonResponse({ error_code: "validation.field_range", message: "'ada' is already in use here." }, 422);
      state = { ...state, ...change, address: `${change.name ?? state.name}@reef.example` };
      return jsonResponse(state);
    },
  });
  const { user } = renderWithProviders(<CommunitySection />);
  expect(await screen.findByText("community@reef.example")).toBeInTheDocument();
  await user.click(screen.getByRole("switch", { name: "Let people join by following" }));
  expect(await screen.findByText(/You answer under Join requests/)).toBeInTheDocument();

  await user.clear(screen.getByLabelText("Name"));
  await user.type(screen.getByLabelText("Name"), "ada");
  await user.click(screen.getByRole("button", { name: "Rename" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("'ada' is already in use here.");
  await user.clear(screen.getByLabelText("Name"));
  await user.type(screen.getByLabelText("Name"), "Reef{Enter}");
  expect(await screen.findByText("reef@reef.example")).toBeInTheDocument();
});

it("says when the server has no such thing", async () => {
  routeFetch({ "GET /api/v1/federation/community": jsonResponse({ detail: "Not Found" }, 404) });
  renderWithProviders(<CommunitySection />);
  expect(await screen.findByText(/too old for a community address/)).toBeInTheDocument();
});

it("lets staff remove or ban someone who joined by following, and nothing that needs an account here", () => {
  const owner = { user_id: "me", roles_ids: ["owner"] } as unknown as UserProfile;
  const member = { user_id: "u", username: "bob", roles_ids: [], membership_status: "federated", moderation_state: { is_banned: false, is_timed_out: false } } as unknown as Member;
  expect(actionsFor(member, owner)).toEqual(["kick", "ban"]);
});

it("has words for these in the audit log", () => {
  const entry = (over: Partial<AuditLogEntry>) => ({ id: "1", group: "federation", title: "", created_at: "", actor: null, target: null, channel: null, changes: [], details: {}, ...over }) as AuditLogEntry;
  const on = entry({ action: "community_changed", changes: [{ field: "enabled", before: false, after: true }] });
  expect(sentenceOf(on)).toBe("turned the community address on");
  expect(changesShown(on)).toEqual([]);
  const blocked = entry({ action: "peer_status_changed", details: { status: "blocked" }, changes: [{ field: "block_reasons", added: ["spam"], removed: [] }] });
  expect(notesOf(blocked)).toEqual(["Spam"]);
  expect(notesOf(entry({ action: "peers_imported", details: { status: "blocked", reasons: ["ban_evasion"] } }))).toEqual(["Getting around a ban"]);
});
