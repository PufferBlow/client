import { beforeEach, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { followerName } from "../../features/federation/followers";
import { jsonResponse, routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { PrivacySection } from "./PrivacySection";

beforeEach(() => signIn("tok"));

it("lets someone choose to approve followers, and answer the ones waiting", async () => {
  const bob = { actor: "https://there.example/users/bob", handle: "bob@there.example", asked_at: "2026-12-30T12:00:00Z" };
  const state = { approval_required: false, requests: [] as (typeof bob)[] };
  const answers: unknown[] = [];
  routeFetch({
    "GET /api/v1/federation/followers/requests": () => jsonResponse(state),
    "PUT /api/v1/federation/followers/approval": (_url: URL, init: RequestInit) => {
      state.approval_required = (JSON.parse(String(init.body)) as { required: boolean }).required;
      state.requests = [bob];
      return jsonResponse({});
    },
    "POST /api/v1/federation/followers/requests": (_url: URL, init: RequestInit) => {
      answers.push(JSON.parse(String(init.body)));
      state.requests = [];
      return jsonResponse({});
    },
  });
  const { user } = renderWithProviders(<PrivacySection />);
  const choice = await screen.findByRole("switch", { name: "Approve followers yourself" });
  expect(screen.queryByText("Waiting for you")).not.toBeInTheDocument();
  await user.click(choice);
  await user.click(await screen.findByRole("button", { name: "Approve bob@there.example" }));
  expect(await screen.findByText("Nobody right now.")).toBeInTheDocument();
  await waitFor(() => expect(answers).toEqual([expect.objectContaining({ actor: bob.actor, approve: true })]));
});

it("names a follower from their link when the server doesn't", () => {
  expect(followerName({ actor: "https://m.example/@eve", asked_at: "" })).toBe("eve@m.example");
  expect(followerName({ actor: "not a link", asked_at: "" })).toBe("not a link");
});
