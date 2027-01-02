import { CustomEmojiProvider } from "../features/catalog/CustomEmojiProvider";
import { Outlet, useLocation } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { InstanceOfflineBanner } from "../components/instance/InstanceOfflineBanner";
import { ChannelTagsProvider } from "../features/channels/ChannelTagsProvider";
import { channelKeys } from "../features/channels/hooks";
import { QuickSwitcher } from "../features/desktop/QuickSwitcher";
import { useShortcuts } from "../features/desktop/useShortcuts";
import { useDesktopPresence } from "../features/desktop/useDesktopPresence";
import { CallOverlay } from "../components/dashboard/CallOverlay";
import { ServerRail } from "../components/dashboard/ServerRail";
import { UserDock } from "../components/dashboard/UserDock";
import { VoiceSwitchDialog } from "../components/dashboard/VoiceSwitchDialog";
import { InstanceSlowBanner } from "../components/instance/InstanceSlowBanner";
import { InstanceUnavailable } from "../components/instance/InstanceUnavailable";
import { ProfileCardProvider } from "../components/profile/ProfileCardProvider";
import { isShutOut, useInstanceStatus } from "../features/instance/status";
import { useRegisterDevice } from "../features/dms/encryption";
import { CallProvider } from "../features/calls/CallProvider";
import { RealtimeProvider } from "../features/realtime/RealtimeProvider";
import { VoiceOverlayReporter } from "../features/voice/VoiceOverlayReporter";
import { VoiceProvider } from "../features/voice/VoiceProvider";
import { useRememberAppLocation } from "../features/navigation/lastAppLocation";
import { SidebarBackdrop, SidebarDrawerProvider } from "../features/navigation/sidebarDrawer";
import { useSessionKeeper } from "../hooks/useSessionKeeper";

/** Full-page screens (settings, control panel) take the whole window; the server rail is for the chat views. */
const isFullPage = (pathname: string) => /^\/(settings|control-panel)(\/|$)/.test(pathname);

const isHubHome = (pathname: string) => /^\/dashboard\/?$/.test(pathname);

/** The global keys, the quick switcher and what the desktop is told (badge, notifications, links). Inside the providers, and apart so their data doesn't redraw the shell. */
function Shortcuts() {
  useShortcuts();
  useDesktopPresence();
  return <QuickSwitcher />;
}

/**
 * App shell: server rail on the left, routed view filling the rest, realtime socket behind it.
 * When the instance can't be used at all, a full-window screen covers it (the shell stays
 * mounted, inert, so it is back as it was once the instance is).
 */
export function DashboardLayout() {
  useSessionKeeper();
  useRegisterDevice();
  useRememberAppLocation();
  const { pathname } = useLocation();
  const showRail = !isFullPage(pathname);
  // The hub home is a landing page: no sidebar for the card to float over.
  const showUserPanel = showRail && !isHubHome(pathname);
  const status = useInstanceStatus();
  // A refused session covers the app. So does a silent instance, unless there is a view to keep showing; a slow one
  // only gets a note.
  const queryClient = useQueryClient();
  const offline = status === "unreachable" && queryClient.getQueryData(channelKeys.list) !== undefined;
  const blocked = (status === "unreachable" && !offline) || isShutOut(status);

  return (
    <RealtimeProvider>
      <VoiceProvider>
        <CallProvider>
          <CustomEmojiProvider>
            <ChannelTagsProvider>
            <ProfileCardProvider>
              <SidebarDrawerProvider>
                <div className="relative flex h-full min-w-0 flex-1">
                  <div
                    inert={blocked}
                    aria-hidden={blocked || undefined}
                    className={`relative flex h-full min-w-0 flex-1 bg-background p-2 ${showRail ? "pl-0" : ""}`}
                  >
                    {showRail && <ServerRail clearUserPanel={showUserPanel} />}
                    {/* Without the sidebars beside it, the page leaves room under it for the dock. */}
                    <div
                      className={`flex min-h-0 min-w-0 flex-1 gap-2 ${showUserPanel ? "max-md:pb-[calc(var(--dock-h,56px)+8px)]" : ""}`}
                    >
                      <Outlet />
                    </div>
                    <SidebarBackdrop />
                    {/* Its own card, floating bottom-left across the server list and the sidebar (72px + 288px, less the gutter). */}
                    {showUserPanel && (
                      <div className="pointer-events-none absolute bottom-2 left-2 z-10 w-[352px] max-w-[calc(100%-1rem)]">
                        <UserDock />
                      </div>
                    )}
                    <VoiceSwitchDialog />
                    <VoiceOverlayReporter />
                  </div>
                  {status === "slow" && <InstanceSlowBanner />}
                  {offline && <InstanceOfflineBanner />}
                  {!isShutOut(status) && <Shortcuts />}
                  {blocked && <InstanceUnavailable status={status} />}
                  <CallOverlay />
                </div>
              </SidebarDrawerProvider>
            </ProfileCardProvider>
            </ChannelTagsProvider>
          </CustomEmojiProvider>
        </CallProvider>
      </VoiceProvider>
    </RealtimeProvider>
  );
}
