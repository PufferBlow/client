import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import { routeFetch, signIn } from "../../test/helpers";
import { renderWithProviders } from "../../test/render";
import { MemberList } from "./MemberList";

let reach: (() => void) | null = null;
let pictures: { src: string; onload?: () => void }[] = [];
beforeEach(() => {
  signIn("tok");
  reach = null;
  pictures = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private callback: IntersectionObserverCallback) {}
      observe() {
        reach = () => this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      disconnect() {
        reach = null;
      }
    },
  );
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      onload?: () => void;
      constructor() {
        pictures.push(this);
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const person = (i: number, avatar_url: string | null) => ({
  user_id: `u${i}`,
  username: `fish${String(i).padStart(2, "0")}`,
  status: "online",
  origin_server: "localhost:7575",
  membership_status: "active",
  roles_ids: ["user"],
  resolved_roles: [],
  avatar_url,
});
const helper = { roles_ids: ["user", "helper"], resolved_roles: [{ role_id: "helper", role_name: "Helper" }] };
const backend = (count: number, avatar: (i: number) => string | null = () => null, helpers = 0) => {
  const users = Array.from({ length: count }, (_, i) => ({ ...person(i, avatar(i)), ...(i < helpers && helper) }));
  routeFetch({ "GET /api/v1/users/list": { users }, "POST /api/v1/users/profile": { user_data: users[0] } });
};
const rows = () => screen.queryAllByRole("button", { name: /^View / }).length;

describe("the member list beside the chat", () => {
  it("draws twenty, and twenty more when the end comes near, and still counts everyone", async () => {
    backend(45);
    renderWithProviders(<MemberList />);
    await waitFor(() => expect(rows()).toBe(20));
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("45");
    act(() => reach!());
    await waitFor(() => expect(rows()).toBe(40));
    act(() => reach!());
    await waitFor(() => expect(rows()).toBe(45));
    expect(reach).toBeNull();
  });

  it("shows placeholders until the pictures of the next people are there", async () => {
    backend(25, (i) => (i >= 20 ? `/storage/a${i}.png` : null));
    renderWithProviders(<MemberList />);
    await waitFor(() => expect(rows()).toBe(20));
    expect(pictures).toHaveLength(0);
    act(() => reach!());
    expect(await screen.findByText("Loading more members…")).toBeInTheDocument();
    expect(pictures).toHaveLength(5);
    expect(rows()).toBe(20);
    await act(async () => pictures.forEach((p) => p.onload?.()));
    expect(rows()).toBe(25);
    expect(screen.queryByText("Loading more members…")).not.toBeInTheDocument();
  });

  it("does not wait forever for a picture", async () => {
    backend(3, () => "/storage/slow.png");
    renderWithProviders(<MemberList />);
    await screen.findByText("Loading more members…");
    await waitFor(() => expect(rows()).toBe(3), { timeout: 3000 });
  });

  it("folds a role's group, loads the people after it instead, and remembers", async () => {
    backend(50, () => null, 25);
    const { user, unmount } = renderWithProviders(<MemberList />);
    await waitFor(() => expect(rows()).toBe(20));
    expect(screen.queryByRole("button", { name: /^Members/ })).not.toBeInTheDocument();
    const heading = screen.getByRole("button", { name: "Helper — 25" });
    expect(heading).toHaveAttribute("aria-expanded", "true");
    await user.click(heading);
    expect(heading).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("fish00")).not.toBeInTheDocument();
    expect(screen.getByText("fish25")).toBeInTheDocument();
    expect(rows()).toBe(20);

    unmount();
    renderWithProviders(<MemberList />);
    await waitFor(() => expect(rows()).toBe(20));
    const again = screen.getByRole("button", { name: "Helper — 25" });
    expect(again).toHaveAttribute("aria-expanded", "false");
    await user.click(again);
    expect(screen.getByText("fish00")).toBeInTheDocument();
  });
});
