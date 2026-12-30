import { useState } from "react";
import { Button, cn, Spinner } from "@pufferblow/spines";
import { ago, until } from "../../../features/health/format";
import { useRunJob } from "../../../features/health/hooks";
import { jobWords } from "../../../features/health/summary";
import type { HealthJob } from "../../../features/health/types";
import { showToast } from "../../../lib/toast";
import { classifyAuthError } from "../../../utils/authErrors";

/** What the server does by itself, when it last did, and a way to have it done now. */
export function JobsCard({ jobs, mayRun }: { jobs: HealthJob[]; mayRun: boolean }) {
  const run = useRunJob();
  const [started, setStarted] = useState<string | null>(null);

  const start = async (job: HealthJob) => {
    setStarted(job.id);
    try {
      await run.mutateAsync(job.id);
      showToast(`Done: ${jobWords(job).name.toLowerCase()}.`);
    } catch (error) {
      showToast(classifyAuthError(error, "That job did not finish. The server's log says why.").message, "error");
    } finally {
      setStarted(null);
    }
  };

  return (
    <section aria-label="Upkeep" className="flex flex-col gap-3 rounded-lg bg-background-secondary p-5">
      <div className="flex flex-col gap-1">
        <h2 className="pb-section-label m-0">Upkeep</h2>
        <p className="pb-meta m-0">What the server does by itself, on a timer.</p>
      </div>
      <ul className="m-0 grid list-none gap-x-10 p-0 xl:grid-cols-2">
        {jobs.map((job) => {
          const words = jobWords(job);
          const busy = job.running || started === job.id;
          return (
            <li key={job.id} className="flex min-h-14 items-center gap-4 border-t border-border-secondary py-2.5">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-semibold text-text">{words.name}</span>
                {words.does && <span className="text-xs leading-normal text-text-tertiary">{words.does}</span>}
              </span>
              <span className={cn("shrink-0 text-right text-xs leading-normal", job.failing ? "text-error-text" : "text-text-tertiary")}>
                {busy ? (
                  <span className="flex items-center gap-2">
                    <Spinner className="size-3.5" /> Running
                  </span>
                ) : (
                  <>
                    <span className="block">{job.failing ? `Failed ${ago(job.failed_at)}` : job.last_run ? `Ran ${ago(job.last_run)}` : "Not since the restart"}</span>
                    <span className="block text-text-tertiary">{job.enabled ? `Next ${until(job.next_run)}` : "Switched off"}</span>
                  </>
                )}
              </span>
              {mayRun && (
                <Button size="sm" variant="secondary" disabled={busy || started !== null} aria-label={`Run "${words.name}" now`} onClick={() => void start(job)}>
                  Run now
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
