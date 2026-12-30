import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter, useNavigate } from "react-router";
import { useLinkedMessage } from "./linkedMessage";

const jump = vi.fn();

/** A channel whose older pages arrive one at a time; the wanted message is on page `on`. */
function Channel({ on, pages }: { on: number; pages: number }) {
  const [loaded, setLoaded] = useState(1);
  const navigate = useNavigate();
  useLinkedMessage({ has: () => loaded >= on, settled: true, hasOlder: loaded < pages, loadOlder: () => setLoaded((n) => n + 1), jump });
  return (
    <>
      <button onClick={() => navigate("/here", { state: { messageId: "m1" } })}>link</button>
      <button onClick={() => navigate("/there")}>away</button>
      <button onClick={() => navigate(-1)}>back</button>
      <p>{loaded} loaded</p>
    </>
  );
}

const open = (on: number, pages: number) => {
  jump.mockReset();
  render(
    <MemoryRouter>
      <Channel on={on} pages={pages} />
    </MemoryRouter>,
  );
};
const press = (name: string) => act(async () => screen.getByRole("button", { name }).click());

describe("a link to one message", () => {
  it("loads older messages until it turns up, then goes to it once", async () => {
    open(4, 6);
    expect(jump).not.toHaveBeenCalled();
    await press("link");
    expect(screen.getByText("4 loaded")).toBeInTheDocument();
    expect(jump).toHaveBeenCalledTimes(1);
    expect(jump).toHaveBeenCalledWith("m1");
  });

  it("gives up after ten pages, leaving it to say so", async () => {
    open(99, 200);
    await press("link");
    expect(screen.getByText("11 loaded")).toBeInTheDocument();
    expect(jump).toHaveBeenCalledTimes(1);
  });

  it("works again for the next link, but not for going back", async () => {
    open(1, 1);
    await press("link");
    await press("link");
    expect(jump).toHaveBeenCalledTimes(2);
    await press("away");
    await press("back");
    expect(jump).toHaveBeenCalledTimes(2);
  });
});
