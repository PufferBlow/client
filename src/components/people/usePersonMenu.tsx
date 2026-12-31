import { useState } from "react";
import type { Conversation } from "../../features/dms/api";
import { BlockDialog, PersonMenu, RemoveFriendDialog, type MenuPerson, type MenuTarget } from "./PersonMenu";

/** Right-click (or "More") menu for a person, wherever they are listed. Returns `open` for the rows and `node` to render once. */
export function usePersonMenu({ onClosed }: { onClosed?: (conversation: Conversation) => void } = {}) {
  const [target, setTarget] = useState<MenuTarget | null>(null);
  const [asking, setAsking] = useState<{ what: "remove" | "block"; person: MenuPerson } | null>(null);
  return {
    open: setTarget,
    node: (
      <>
        {target && <PersonMenu target={target} onAsk={setAsking} onClosed={onClosed} onClose={() => setTarget(null)} />}
        {asking?.what === "remove" && <RemoveFriendDialog person={asking.person} onClose={() => setAsking(null)} />}
        {asking?.what === "block" && <BlockDialog person={asking.person} onClose={() => setAsking(null)} />}
      </>
    ),
  };
}

/** Where a menu opens for a click on its "More" button. */
export const under = (element: HTMLElement) => {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.bottom + 4 };
};
