import { Link } from "react-router";
import { CircleAlert, TriangleAlert, UserRound } from "lucide-react";
import { Button, cn, fishUrl } from "@pufferblow/spines";
import type { Task } from "../../../features/overview/words";

const LOOK = {
  broken: { icon: CircleAlert, tint: "bg-error/10", tone: "text-error-text" },
  soon: { icon: TriangleAlert, tint: "bg-warning/10", tone: "text-warning" },
  person: { icon: UserRound, tint: "bg-surface", tone: "text-text-tertiary" },
} as const;

export interface AttentionCardProps {
  tasks: readonly Task[];
  /** Health, requests or reports have not all answered yet, so an empty list says nothing. */
  checking: boolean;
  /** Something could not be asked: what it was, and that the list may be short. */
  unknown: string | null;
  mayOpen: (screen: string) => boolean;
}

/** What needs the owner, with the way to each. One line when nothing does. */
export function AttentionCard({ tasks, checking, unknown, mayOpen }: AttentionCardProps) {
  const clear = tasks.length === 0 && !checking && !unknown;
  return (
    <section aria-label="Needs you" className="flex flex-col gap-4 rounded-lg bg-background-secondary p-5">
      {tasks.length === 0 ? (
        <div className="flex items-center gap-4">
          {clear && <img src={fishUrl("happy", "sage")} alt="" width={48} height={48} draggable={false} className="size-12 shrink-0 select-none" />}
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="pb-title m-0">{checking ? "Checking the server…" : unknown ? "Nothing else needs you" : "Nothing needs you"}</h2>
            {clear && <p className="m-0 text-sm text-text-tertiary">Everything is working and nobody is waiting for an answer.</p>}
          </div>
        </div>
      ) : (
        <>
          <h2 className="pb-title m-0">Needs you</h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {tasks.map((task) => {
              const { icon: Icon, tint, tone } = LOOK[task.level];
              return (
                <li key={task.id} className={cn("flex items-center gap-3 rounded-md px-3.5 py-3", tint)}>
                  <Icon size={18} aria-hidden="true" className={cn("shrink-0", tone)} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm leading-normal">
                    <span className="font-semibold text-text">{task.title}</span>
                    {task.detail && <span className="break-words text-text-body">{task.detail}</span>}
                  </span>
                  {mayOpen(task.screen) && (
                    <Button asChild size="sm" variant="secondary">
                      <Link to={`/control-panel/${task.screen}`}>{task.button}</Link>
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {unknown && (
        <p role="alert" className="m-0 text-sm text-warning">
          {unknown}
        </p>
      )}
    </section>
  );
}
