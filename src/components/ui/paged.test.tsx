import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Paged } from "./Paged";

const names = (count: number) => Array.from({ length: count }, (_, i) => `row ${i + 1}`);
const list = (items: string[], of?: string) => (
  <Paged label="Row pages" items={items} of={of}>
    {(rows) => (
      <ul>
        {rows.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    )}
  </Paged>
);
const shown = () => screen.getAllByRole("listitem").map((li) => li.textContent);

describe("a paged list", () => {
  it("shows twenty rows, then the rest on the next page, from its top", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(list(names(45)));
    expect(shown()).toEqual(names(20));
    await userEvent.click(screen.getByRole("button", { name: "Page 3" }));
    expect(shown()).toEqual(names(45).slice(40));
    expect(screen.getByRole("status")).toHaveTextContent("41–45 of 45");
    expect(scroll).toHaveBeenCalledOnce();
  });

  it("has no page buttons when everything fits", () => {
    render(list(names(20)));
    expect(shown()).toHaveLength(20);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("steps back when the last page empties, and starts over for another list", async () => {
    const { rerender } = render(list(names(41), "a"));
    await userEvent.click(screen.getByRole("button", { name: "Page 3" }));
    rerender(list(names(40), "a"));
    expect(shown()).toEqual(names(40).slice(20));
    rerender(list(names(40), "b"));
    expect(shown()).toEqual(names(20));
  });
});
