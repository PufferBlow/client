import { useFolded } from "../../lib/useFolded";

/**
 * Which channel groups are folded up in the sidebar, kept on this device. A folded group still shows the
 * channel you are in and any with something unread, so folding never hides what needs you.
 */
export const useCollapsedCategories = () => useFolded("pb_collapsed_categories");
