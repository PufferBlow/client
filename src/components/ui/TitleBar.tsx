import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { useMatch, useNavigate } from "react-router";
import { ChevronLeft, ChevronRight, Copy, Minus, Search, Square, X } from "lucide-react";
import { UpdateButton } from "../../features/desktop/UpdateButton";
import { shortcutLabel } from "../../features/desktop/platform";
import { setSwitcherOpen } from "../../features/desktop/switcherStore";
import { useInstanceStatus } from "../../features/instance/status";
import { useServerInfo } from "../../features/server/hooks";
import { InboxButton } from "../inbox/Inbox";
import { Button } from "@pufferblow/spines";

const DRAG = { WebkitAppRegion: "drag" } as CSSProperties;
const NO_DRAG = { WebkitAppRegion: "no-drag" } as CSSProperties;
/** Room the Windows controls take on the right (Chromium says where the bar is free); nothing elsewhere. */
const BESIDE_OVERLAY = "calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw))";
/** Room for the traffic lights on macOS. */
const TRAFFIC_LIGHTS = 76;

const navButton = "flex h-7 w-7 items-center justify-center rounded-md border-0 bg-transparent text-text-secondary hover:bg-hover hover:text-text";
const windowButton = "flex h-full w-11 items-center justify-center text-text-secondary hover:bg-hover hover:text-text";

function useWindowFocused(): boolean {
  const [focused, setFocused] = useState(() => document.hasFocus());
  useEffect(() => {
    const update = () => setFocused(document.hasFocus());
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
    };
  }, []);
  return focused;
}

/** The name of the server being looked at, so the window says where you are. */
function SpaceName() {
  const { data: server } = useServerInfo();
  return <span className="truncate font-medium text-text">{server?.server_name ?? "Pufferblow"}</span>;
}

export function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const navigate = useNavigate();
  const focused = useWindowFocused();
  const platform = window.electron?.platform;
  // The inbox, search and history belong to a signed-in account, so they stay off the login and sign-up screens,
  // and go away when the session ends.
  const signedOut = useInstanceStatus() === "signed_out";
  const inAccountArea = [useMatch("/dashboard/*"), useMatch("/settings/*"), useMatch("/control-panel/*")].some((match) => match !== null);
  const signedInArea = inAccountArea && !signedOut;

  useEffect(() => {
    window.electron?.onMaximizeChange(setIsMaximized);
  }, []);

  // Full-window layers start below the bar, so the window buttons never sit on top of their controls.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--titlebar-h", "40px");
    return () => {
      root.style.removeProperty("--titlebar-h");
    };
  }, []);

  const handleMinimize = useCallback(() => window.electron?.minimize(), []);
  const handleMaximize = useCallback(() => window.electron?.maximize(), []);
  const handleClose = useCallback(() => window.electron?.close(), []);
  // Windows and macOS draw their own window buttons (see `electron/main.ts`).
  const ownButtons = platform !== "win32" && platform !== "darwin";

  return (
    <div
      data-focused={focused}
      className="flex h-10 shrink-0 items-center border-b border-border bg-background-secondary select-none data-[focused=false]:[&>*]:opacity-50"
      style={{ ...DRAG, paddingRight: BESIDE_OVERLAY, paddingLeft: platform === "darwin" ? TRAFFIC_LIGHTS : undefined }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1 pl-2 text-sm">
        {signedInArea ? (
          <>
            <div className="flex items-center" style={NO_DRAG}>
              <Button variant="plain" type="button" className={navButton} aria-label="Back" title="Back (Alt+Left)" onClick={() => navigate(-1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="plain" type="button" className={navButton} aria-label="Forward" title="Forward (Alt+Right)" onClick={() => navigate(1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <span className="min-w-0 truncate pl-1">
              <SpaceName />
            </span>
          </>
        ) : (
          <span className="pl-2 font-medium text-text">Pufferblow</span>
        )}
      </div>

      {signedInArea && (
        <Button variant="plain"
          type="button"
          onClick={() => setSwitcherOpen(true)}
          style={NO_DRAG}
          className="flex h-7 w-[min(360px,35vw)] shrink-0 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-sm text-text-muted hover:border-border-secondary"
        >
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-left">Jump to…</span>
          <kbd className="font-sans text-xs">{shortcutLabel("K")}</kbd>
        </Button>
      )}

      <div className="flex h-full min-w-0 flex-1 justify-end">
        <div className="flex h-full" style={NO_DRAG}>
          <UpdateButton />
          {signedInArea && <InboxButton />}
          {ownButtons && (
            <>
              <Button variant="plain" type="button" onClick={handleMinimize} className={windowButton} aria-label="Minimize">
                <Minus className="h-4 w-4" />
              </Button>
              <Button variant="plain" type="button" onClick={handleMaximize} className={windowButton} aria-label={isMaximized ? "Restore" : "Maximize"}>
                {isMaximized ? <Copy className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
              </Button>
              <Button variant="plain" type="button" onClick={handleClose} className={`${windowButton} hover:bg-error hover:text-on-error`} aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
