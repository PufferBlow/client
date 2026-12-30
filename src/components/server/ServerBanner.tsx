import type { CSSProperties, ReactNode } from "react";
import { Globe, Users } from "lucide-react";
import type { ServerInfo } from "../../features/server/types";
import { bannerBackground, memberLine, NAME_STYLES, type BannerHeight, type ServerLook } from "../../lib/serverLook";

const HEIGHT: Record<BannerHeight, number> = { compact: 72, regular: 118, tall: 176 };

/** The top of the channel list: the server's banner with its name on it, laid out the way the owner chose. */
export function ServerBanner({ look, picture, name, address, info, children }: {
  look: ServerLook;
  picture: string | null;
  name: string;
  address?: string;
  info?: Pick<ServerInfo, "members_count" | "online_members">;
  /** What sits over the banner: the menu button. */
  children?: ReactNode;
}) {
  const line = look.bannerLine === "address" ? address : look.bannerLine === "members" ? memberLine(info) : "";
  const LineIcon = look.bannerLine === "members" ? Users : Globe;
  const fade = (percent: number) => `color-mix(in srgb, ${look.ground} ${percent}%, transparent)`;
  // It runs into the channel list, with dark ground kept under the name. A compact banner is all name, so there the
  // dark comes in from the left and the art keeps the right side.
  const shade =
    look.bannerHeight === "compact"
      ? `linear-gradient(to top, ${look.ground} 0, transparent 26px), linear-gradient(to right, ${fade(86)} 0, ${fade(66)} 45%, transparent 92%)`
      : `linear-gradient(to top, ${look.ground} 0, ${fade(70)} 46px, transparent 86px)`;
  const style: CSSProperties = { height: HEIGHT[look.bannerHeight], background: `${shade}, ${bannerBackground(look, picture, "85% 30%")}` };
  return (
    <div data-testid="server-banner" className="relative shrink-0" style={style}>
      <div className="pointer-events-none absolute inset-x-3.5 bottom-3 pr-8">
        <h2 className="m-0 truncate text-xl leading-[1.2] text-text" style={NAME_STYLES[look.nameFont]}>
          {name}
        </h2>
        {line && (
          <div className="mt-1 flex items-center gap-1 text-xs text-text-body">
            <LineIcon size={11} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{line}</span>
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
