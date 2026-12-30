import { useMemo } from "react";
import { PUFF_FACES, puffReaction } from "@pufferblow/spines";
import { useTopReactions } from "../../lib/reactionUsage";

/** How many faces the message toolbar has room for beside its actions; the menu has all six. */
const SHOWN = 3;

/** The puff faces this person reacts with most, filled up with the rest in their usual order. */
export function useQuickFaces() {
  // Far more than there are faces, since other emoji are counted too.
  const used = useTopReactions(50);
  return useMemo(() => {
    const favourites = used.flatMap((reaction) => PUFF_FACES.filter(({ face }) => puffReaction(face) === reaction));
    return [...favourites, ...PUFF_FACES.filter((f) => !favourites.includes(f))].slice(0, SHOWN);
  }, [used]);
}
