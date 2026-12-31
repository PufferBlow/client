import type { CSSProperties } from "react";
import { lookOf } from "@pufferblow/spines";
import { nameColour } from "../../features/users/nameColour";
import type { UserProfile } from "../../features/users/types";

/** A name in the font and colour its owner chose. `dim` (someone who is not here) keeps the font and drops the colour. */
export function PersonName({ name, person, dim = false, size, className = "" }: { name: string; person: UserProfile | undefined; dim?: boolean; size?: number; className?: string }) {
  const look = person && lookOf(person);
  const font = look && (look.settings.name_font !== "barlow" || size) ? (size ? look.nameStyle.font.replace(/\d+px/, `${size}px`) : look.nameStyle.fontSmall) : undefined;
  const style: CSSProperties = {
    ...(font && { font, letterSpacing: look?.nameStyle.letterSpacing, textTransform: look?.nameStyle.textTransform }),
    ...(person && !dim && { color: nameColour(person), ...look?.namePaint }),
  };
  return (
    <span className={`truncate ${className}`} style={style}>
      {name}
    </span>
  );
}
