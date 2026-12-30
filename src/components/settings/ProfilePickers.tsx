import type { CSSProperties, ReactNode } from "react";
import { PROFILE_TONE_HEX, type ProfileTone, Toggle } from "@pufferblow/spines";

const picked = "aria-pressed:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-text)]";

/** A choice you can see: a small picture of the result with its name under it. */
export function ChoiceTile({ label, name = label, selected, onSelect, style, className = "h-16", children }: { label: string; name?: string; selected: boolean; onSelect: () => void; style?: CSSProperties; className?: string; children?: ReactNode }) {
  return (
    <Toggle type="button" aria-label={name} pressed={selected} onPressedChange={onSelect} className="group/tile flex min-w-0 cursor-pointer flex-col gap-2 border-0 bg-transparent p-0 text-left outline-none">
      <span
        aria-hidden="true"
        className={`relative isolate grid w-full place-items-center overflow-hidden rounded-md bg-surface-secondary transition-shadow duration-(--motion-fast) group-hover/tile:shadow-[0_0_0_2px_var(--color-surface),0_0_0_3px_var(--color-text-muted)] group-focus-visible/tile:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-focus)] group-aria-pressed/tile:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-text)] ${className}`}
        style={style}
      >
        {children}
      </span>
      <span className="truncate text-xs font-medium text-text-tertiary group-aria-pressed/tile:text-text">{label}</span>
    </Toggle>
  );
}

export function TileGrid({ children, min = 104 }: { children: ReactNode; min?: number }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))` }}>
      {children}
    </div>
  );
}

/** The colours a person may wear, drawn as plain dots. */
export function ToneDots({ label, tones, value, onChange }: { label: string; tones: readonly ProfileTone[]; value: ProfileTone; onChange: (tone: ProfileTone) => void }) {
  return (
    <div className="flex flex-wrap gap-3">
      {tones.map((tone) => (
        <Toggle
          key={tone}
          type="button"
          aria-label={`${label}: ${tone}`}
          title={tone}
          pressed={value === tone}
          onPressedChange={() => onChange(tone)}
          className={`size-8 cursor-pointer rounded-full border-0 transition-shadow duration-(--motion-fast) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus ${picked}`}
          style={{ background: PROFILE_TONE_HEX[tone] }}
        />
      ))}
    </div>
  );
}
