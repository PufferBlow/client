import { useQueryClient } from "@tanstack/react-query";
import { WifiOff } from "lucide-react";
import { useReconnect } from "../../features/instance/useReconnect";
import { setInstanceStatus } from "../../features/instance/status";
import { Button } from "@pufferblow/spines";

/**
 * The instance can't be reached, but there is something to show: the app stays, with a note saying what is on screen
 * is from before. It reconnects on its own, like the full-window screen does when there is nothing to show.
 */
export function InstanceOfflineBanner() {
  const queryClient = useQueryClient();
  const { checking, secondsLeft, retryNow } = useReconnect(() => {
    setInstanceStatus("ok");
    void queryClient.invalidateQueries();
  });

  return (
    <div role="status" className="pointer-events-none absolute left-1/2 top-3 z-40 -translate-x-1/2 px-3">
      <div className="pointer-events-auto flex items-center gap-2 whitespace-nowrap rounded-full border border-border-secondary bg-surface-secondary py-1.5 pl-4 pr-1.5 text-[13px] text-text-secondary shadow-lg">
        <WifiOff size={14} className="shrink-0 text-error-text" aria-hidden="true" />
        <span>Offline. Showing what was saved.</span>
        <Button variant="plain" type="button" onClick={retryNow} disabled={checking} className="rounded-full border-0 bg-hover px-3 py-1 text-text">
          {checking ? "Checking…" : `Retry (${secondsLeft}s)`}
        </Button>
      </div>
    </div>
  );
}
