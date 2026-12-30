import { toast } from "@pufferblow/spines";

// One id for all of them, so a new notice replaces the old one rather than stacking under it.
const ID = "notice";

/** One transient notice at a time (the `<Toaster/>` in main.tsx shows it). */
export function showToast(text: string, tone: "info" | "error" = "info"): void {
  if (tone === "error") toast.error(text, { id: ID });
  else toast.message(text, { id: ID });
}
