import type { ReactNode } from "react";
import { fishUrl, patternUrl, type Expression } from "@pufferblow/spines";

/** Nothing to show: one of the fish among the bubbles, what that means, and what to do about it. */
export function PufferEmpty({ face, tone = "paper", title, children, action }: { face: Expression; tone?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="relative grid min-h-[320px] flex-1 place-items-center overflow-hidden">
      {/* The pattern is drawn in ink for coloured banners; turned white, it shows on the dark panel. */}
      <div aria-hidden="true" className="absolute inset-0 opacity-25 invert" style={{ background: `url(${patternUrl("bubbles")}) center / 220px`, maskImage: "radial-gradient(closest-side, black, transparent)", WebkitMaskImage: "radial-gradient(closest-side, black, transparent)" }} />
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(260px_160px,var(--color-surface)_45%,transparent)]" />
      <div className="relative flex flex-col items-center px-8 text-center">
        <img src={fishUrl(face, tone)} alt="" width={88} height={88} draggable={false} className="size-[88px] select-none" />
        <p className="pb-title m-0 mt-4">{title}</p>
        {children && <p className="m-0 mt-1.5 max-w-[340px] text-sm text-text-tertiary">{children}</p>}
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}
