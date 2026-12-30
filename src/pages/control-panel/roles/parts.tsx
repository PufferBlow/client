import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { BADGE_PALETTE, BADGE_TONES, type BadgeTone, badgeColour, Button, RoleBadge, type RoleBadgeData, RoleTag, Toggle } from "@pufferblow/spines";
import { Avatar } from "../../../components/dashboard/Avatar";

/** A role's badge, or the dot that stands in for one. */
export function RoleMark({ badge, size }: { badge: RoleBadgeData | null | undefined; size: number }) {
  if (badge) return <RoleBadge badge={badge} size={size} />;
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <span className="size-2.5 rounded-full bg-text-muted" />
    </span>
  );
}

export function BackToRoles({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="plain" type="button" onClick={onClick} className="-mb-2 inline-flex h-10 cursor-pointer items-center gap-2 self-start border-0 bg-transparent p-0 text-sm font-medium text-text-tertiary hover:text-text">
      <ArrowLeft size={16} aria-hidden="true" />
      All roles
    </Button>
  );
}

/** A label over something that is not a single input. */
export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2.5">
      <span className="text-sm font-semibold text-text-body">{label}</span>
      {children}
    </div>
  );
}

export function BadgeColours({ value, onChange, disabled }: { value: BadgeTone | null; onChange: (tone: BadgeTone) => void; disabled?: boolean }) {
  return (
    <Labelled label="Colour">
      <div className="flex flex-wrap gap-2">
        {BADGE_TONES.map((tone) => (
          <Toggle
            key={tone}
            type="button"
            aria-label={`Colour: ${tone}`}
            title={tone}
            disabled={disabled}
            pressed={value === tone}
            onPressedChange={() => onChange(tone)}
            className="size-11 cursor-pointer rounded-full border-2 border-transparent bg-transparent p-1 disabled:cursor-default aria-pressed:border-text"
          >
            <span className="block size-full rounded-full" style={{ background: BADGE_PALETTE[tone] }} />
          </Toggle>
        ))}
      </div>
    </Labelled>
  );
}

/** The badge where people will meet it: after a name in chat, and on the role's tag. */
export function RolePreview({ name, badge }: { name: string; badge: RoleBadgeData | null }) {
  return (
    <div className="flex flex-col gap-3.5">
      <span className="text-sm font-semibold text-text-body">How it looks in chat</span>
      <div aria-label="Preview in chat" role="group" className="flex flex-col gap-5 rounded-lg bg-background p-6">
        <div className="flex gap-3.5">
          <Avatar name="Vexa" seed="Vexa" size={40} />
          <div className="min-w-0">
            <div className="flex items-center gap-[7px]">
              <span className="pb-username">Vexa</span>
              {badge && <RoleBadge badge={badge} size={16} />}
              <span className="pb-timestamp">19:04</span>
            </div>
            <div className="pb-message-body mt-0.5">Doors open in ten minutes!</div>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3.5 border-t border-border-secondary pt-5">
          <RoleMark badge={badge} size={56} />
          <RoleTag name={name.trim() || "New role"} colour={badge ? badgeColour(badge) : "var(--color-text-muted)"} badge={badge} />
        </div>
      </div>
    </div>
  );
}
