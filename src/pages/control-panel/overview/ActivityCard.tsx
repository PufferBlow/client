import { useState } from "react";
import { Link } from "react-router";
import { Button, cn } from "@pufferblow/spines";
import { Chip } from "../../../components/settings/Pickers";
import { niceMax } from "../../../features/health/format";
import { PERIODS, type Figure, type Overview, type Period } from "../../../features/overview/types";
import { compared, FIGURES } from "../../../features/overview/words";

const HEIGHT = 160;
/** Room on the left for the scale. */
const GUTTER = 44;

const NONE: Record<Figure, string> = { people: "Nobody took part", messages: "Nobody wrote anything", joined: "Nobody joined" };

const dayName = (day: string, weekday = false) => new Date(`${day}T00:00:00`).toLocaleDateString([], { day: "numeric", month: "short", ...(weekday ? { weekday: "short" } : {}) });

/** One bar a day. The whole height of a day answers to the pointer, so a short bar is as easy to read as a tall one. */
function Bars({ overview, figure }: { overview: Overview; figure: Figure }) {
  const [hover, setHover] = useState<number | null>(null);
  const { series } = overview;
  const words = FIGURES.find((f) => f.id === figure)!;
  // Whole people and messages: a scale that ends at one would have a half in the middle.
  const top = Math.max(2, niceMax(Math.max(...series.map((d) => d[figure]))));
  const best = series.reduce((a, b) => (b[figure] > a[figure] ? b : a));
  const shown = hover === null ? undefined : series[hover];
  return (
    <div className="relative" style={{ height: HEIGHT + 24 }} onPointerLeave={() => setHover(null)}>
      {[top, top / 2, 0].map((value, i) => (
        <span key={i}>
          <span className="pb-data-axis absolute left-0 -translate-y-1/2 text-right" style={{ top: (i * HEIGHT) / 2, width: GUTTER - 10 }}>
            {Number.isInteger(value) ? value.toLocaleString([], { notation: "compact" }) : ""}
          </span>
          <span aria-hidden="true" className="absolute right-0 h-px bg-border-secondary" style={{ top: (i * HEIGHT) / 2, left: GUTTER }} />
        </span>
      ))}
      <div
        role="img"
        aria-label={`${words.label} a day over ${series.length} days. The most was ${best[figure].toLocaleString()}, on ${dayName(best.day)}.`}
        className="absolute right-0 top-0 flex"
        style={{ left: GUTTER, height: HEIGHT }}
      >
        {series.map((day, i) => (
          <span key={day.day} data-testid="day" className={cn("flex min-w-0 flex-1 items-end justify-center px-px", hover === i && "bg-text/5")} onPointerEnter={() => setHover(i)}>
            {day[figure] > 0 && <span className={cn("w-full max-w-6 rounded-t-sm", hover === null || hover === i ? "bg-text" : "bg-text-muted")} style={{ height: `max(2px, ${(day[figure] / top) * 100}%)` }} />}
          </span>
        ))}
      </div>
      <span className="pb-data-axis absolute bottom-0" style={{ left: GUTTER }}>
        {dayName(series[0]!.day)}
      </span>
      <span className="pb-data-axis absolute bottom-0 right-0">Today</span>
      {shown && (
        <div
          className="pointer-events-none absolute top-2 z-10 flex w-44 flex-col gap-1 rounded-md bg-surface-tertiary px-3 py-2 text-xs text-text-body shadow-lg"
          style={{ left: `clamp(${GUTTER}px, calc(${GUTTER}px + (100% - ${GUTTER}px) * ${(hover! + 0.5) / series.length} - 88px), calc(100% - 176px))` }}
        >
          <span className="font-semibold text-text">{dayName(shown.day, true)}</span>
          {FIGURES.map((f) => (
            <span key={f.id} className="flex justify-between gap-3">
              <span>{f.label}</span>
              <span className="tabular-nums">{shown[f.id].toLocaleString()}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export interface ActivityCardProps {
  overview: Overview;
  period: Period;
  onPeriod: (period: Period) => void;
  /** Another period is on its way, and this is still the one before. */
  loading: boolean;
  mayInvite: boolean;
}

/** Whether people use the server: three figures against the time before, and the days behind the one that is picked. */
export function ActivityCard({ overview, period, onPeriod, loading, mayInvite }: ActivityCardProps) {
  const [figure, setFigure] = useState<Figure>("people");
  const { totals, before, days } = overview;
  return (
    <section aria-label="Activity" aria-busy={loading} className="flex flex-col gap-5 rounded-lg bg-background-secondary p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="pb-title m-0">Activity</h2>
        <div role="group" aria-label="Period" className="flex gap-1.5">
          {PERIODS.map((p) => (
            <Chip key={p} selected={p === period} onClick={() => onPeriod(p)}>
              {p} days
            </Chip>
          ))}
        </div>
      </div>
      <div className={cn("flex flex-col gap-6 transition-opacity", loading && "opacity-60")}>
        <div role="group" aria-label="Figure shown in the chart" className="grid gap-2 sm:grid-cols-3">
          {FIGURES.map(({ id, label }) => (
            <Button
              key={id}
              variant="plain"
              type="button"
              aria-pressed={figure === id}
              aria-label={`${label}: ${totals[id].toLocaleString()}. ${compared(totals[id], before?.[id], days)}.`}
              onClick={() => setFigure(id)}
              className={cn("flex h-auto cursor-pointer flex-col items-start gap-2 whitespace-normal rounded-md border-0 px-4 py-3.5 text-left", figure === id ? "bg-surface-tertiary" : "bg-transparent hover:bg-surface-secondary")}
            >
              <span className="text-sm font-semibold text-text-body">{label}</span>
              <span className="pb-data-figure">{totals[id].toLocaleString()}</span>
              <span className="text-xs text-text-tertiary">{compared(totals[id], before?.[id], days)}</span>
            </Button>
          ))}
        </div>
        {totals[figure] > 0 ? (
          <Bars overview={overview} figure={figure} />
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-text-tertiary">
            <p className="m-0">{NONE[figure]} in the last {days} days.</p>
            {mayInvite && (
              <Button asChild size="sm" variant="secondary">
                <Link to="/control-panel/invites">Invite people</Link>
              </Button>
            )}
          </div>
        )}
        <p className="pb-meta m-0">Taking part means writing in a channel or joining a call. Direct messages are private, so they are not counted. Nor are bots.</p>
      </div>
    </section>
  );
}
