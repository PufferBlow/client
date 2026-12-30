import { useMemo, useState } from "react";
import { buildChart } from "../../../features/health/format";
import { SLOW_MS } from "../../../features/health/summary";
import type { InstanceHealth } from "../../../features/health/types";

const W = 600;
const H = 160;
/** Room on the left for the scale. */
const GUTTER = 44;

const clock = (seconds: number) => new Date(seconds * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const ms = (value: number) => (value < 1 ? "under 1 ms" : `${Math.round(value)} ms`);

/** How long the server takes to answer: the figure for the last hour, and the day behind it. */
export function SpeedCard({ latency }: { latency: InstanceHealth["latency"] }) {
  const { series } = latency;
  const worst = Math.max(0, ...series.map((p) => p.p95));
  // The line for "slow" is only worth its room once the server gets near it; otherwise it flattens everything else.
  const chart = useMemo(() => buildChart(series, W, H, worst > SLOW_MS / 2 ? SLOW_MS : undefined), [series, worst]);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover === null ? undefined : series[hover];
  const slowY = chart.y(SLOW_MS);
  const first = series[0];
  const last = series.at(-1);
  const at = shown && first && last ? (series.length < 2 ? 0.5 : (shown.t - first.t) / Math.max(1, last.t - first.t)) : 0;
  const quiet = latency.samples === 0;

  return (
    <section aria-label="Speed" className="flex flex-col gap-5 rounded-lg bg-background-secondary p-5">
      <div className="flex flex-col gap-1.5">
        <h2 className="pb-section-label m-0">Speed</h2>
        <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-sm text-text-tertiary">
          {quiet ? (
            "Nobody has used the server in the last hour."
          ) : (
            <>
              <span className="pb-data-figure text-text">{ms(latency.p50)}</span> for a typical request, {ms(latency.p95)} for the slowest 5%
            </>
          )}
        </p>
        {!quiet && <p className="pb-meta m-0">{latency.samples.toLocaleString()} {latency.samples === 1 ? "request" : "requests"} in the last hour</p>}
      </div>

      {series.length < 2 || !first || !last ? (
        <p className="pb-meta m-0">The chart fills in as people use the server. It starts over when the server restarts.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div
            data-testid="speed-plot"
            className="relative"
            style={{ height: H + 24 }}
            onPointerLeave={() => setHover(null)}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              setHover(chart.nearest((e.clientX - box.left - GUTTER) / (box.width - GUTTER))?.index ?? null);
            }}
          >
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`How long requests took since ${clock(first.t)}. The slowest 5% peaked at ${ms(worst)}.`} className="absolute top-0 overflow-visible" style={{ left: GUTTER, width: `calc(100% - ${GUTTER}px)`, height: H }}>
              {[0, H / 2, H].map((y) => (
                <line key={y} x1="0" x2={W} y1={y} y2={y} stroke="var(--color-border-secondary)" vectorEffect="non-scaling-stroke" />
              ))}
              {slowY !== null && worst > SLOW_MS / 2 && <line x1="0" x2={W} y1={slowY} y2={slowY} stroke="var(--color-warning)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
              <polyline points={chart.p95} fill="none" stroke="var(--color-text-muted)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              <polyline points={chart.p50} fill="none" stroke="var(--color-text)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              {shown && <line x1={at * W} x2={at * W} y1="0" y2={H} stroke="var(--color-text-tertiary)" vectorEffect="non-scaling-stroke" />}
            </svg>
            {[chart.max, chart.max / 2, 0].map((value, i) => (
              <span key={i} className="pb-data-axis absolute left-0 -translate-y-1/2 text-right" style={{ top: (i * H) / 2, width: GUTTER - 10 }}>
                {value}
              </span>
            ))}
            <span className="pb-data-axis absolute bottom-0" style={{ left: GUTTER }}>
              {clock(first.t)}
            </span>
            <span className="pb-data-axis absolute bottom-0 right-0">{clock(last.t)}</span>
            {shown && (
              <div
                className="pointer-events-none absolute top-2 z-10 flex w-44 flex-col gap-1 rounded-md bg-surface-tertiary px-3 py-2 text-xs text-text-body shadow-lg"
                style={{ left: `clamp(${GUTTER}px, calc(${GUTTER}px + (100% - ${GUTTER}px) * ${at} - 88px), calc(100% - 176px))` }}
              >
                <span className="font-semibold text-text">{clock(shown.t)}</span>
                <span className="flex justify-between gap-3"><span>Typical</span><span className="tabular-nums">{ms(shown.p50)}</span></span>
                <span className="flex justify-between gap-3"><span>Slowest 5%</span><span className="tabular-nums">{ms(shown.p95)}</span></span>
                <span className="flex justify-between gap-3"><span>Requests</span><span className="tabular-nums">{shown.count.toLocaleString()}</span></span>
              </div>
            )}
          </div>
          <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-text-tertiary" style={{ paddingLeft: GUTTER }}>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-3.5 bg-text" />Typical, in ms</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-3.5 bg-text-muted" />Slowest 5%</li>
            {worst > SLOW_MS / 2 && <li className="flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 border-t-2 border-dashed border-warning" />Feels slow</li>}
          </ul>
        </div>
      )}
    </section>
  );
}
