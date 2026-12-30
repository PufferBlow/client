import { Download } from "lucide-react";
import { useUpdates } from "./hooks";
import { Button } from "@pufferblow/spines";

/** Shown in the title bar only once a new version has finished downloading: one press restarts into it. */
export function UpdateButton() {
  const { state, install } = useUpdates();
  if (state?.status !== "ready") return null;
  return (
    <Button variant="plain"
      type="button"
      onClick={() => void install()}
      title={`Pufferblow ${state.version} is ready. Restart to update.`}
      className="mr-2 flex h-6 items-center gap-1.5 self-center rounded-md bg-surface-tertiary px-2.5 text-xs font-semibold text-text hover:bg-active"
    >
      <Download size={13} aria-hidden="true" />
      Update ready · Restart
    </Button>
  );
}
