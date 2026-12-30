import type { ReactNode } from "react";
import { type Tone, TONE_HEX, TONES, Toggle } from "@pufferblow/spines";

/** The ring that sets a picked swatch apart is cut out of whatever surface it sits on. */
const RING = "aria-pressed:shadow-[0_0_0_3px_var(--ground,var(--color-surface-secondary)),0_0_0_5px_var(--color-text)]";

/** A titled set of choices: a section label over the picks. */
export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2.5">
      <span className="pb-section-label text-text-tertiary">{label}</span>
      {children}
    </div>
  );
}

/** One pick from a short list: outlined when chosen, so the one white button on a screen stays the one that saves. */
export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Toggle
      type="button"
      pressed={selected}
      onPressedChange={onClick}
      className={`pb-label-button inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm border-0 px-3 text-xs transition-colors duration-(--motion-fast) ${
        selected ? "bg-active text-text shadow-[inset_0_0_0_1.5px_var(--color-text-tertiary)]" : "bg-surface-tertiary text-text-body hover:bg-active"
      }`}
    >
      {children}
    </Toggle>
  );
}

/** The six identity colours. `ground` is the colour of the surface behind, for the ring around the picked one. */
export function Swatches({ label, value, onChange, ground }: { label: string; value: string | null; onChange: (tone: Tone) => void; ground?: string }) {
  return (
    <div className="flex flex-wrap gap-2.5" style={ground ? ({ ["--ground" as string]: ground } as React.CSSProperties) : undefined}>
      {TONES.map((tone) => (
        <Toggle
          key={tone}
          type="button"
          aria-label={`${label}: ${tone}`}
          pressed={value === tone}
          title={tone}
          onPressedChange={() => onChange(tone)}
          className={`size-[30px] cursor-pointer rounded-full border-0 transition-shadow ${RING}`}
          style={{ background: TONE_HEX[tone] }}
        />
      ))}
    </div>
  );
}
