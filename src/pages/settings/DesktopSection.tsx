import { Button, Progress } from "@pufferblow/spines";
import { SettingsCard, SwitchRow } from "../../components/settings/SettingsParts";
import { useDesktopSettings, useUpdates } from "../../features/desktop/hooks";
import type { UpdateState } from "../../../electron/updates";

function describe(state: UpdateState | null): string {
  if (!state) return "Checking…";
  switch (state.status) {
    case "unsupported":
      return state.reason;
    case "checking":
      return "Looking for updates…";
    case "downloading":
      return `Downloading ${state.version}… ${state.percent}%`;
    case "ready":
      return `${state.version} is ready. It installs when you restart or quit.`;
    case "error":
      return `Couldn't check for updates: ${state.message}`;
    case "idle":
      return state.checkedAt ? `You're up to date. Checked at ${new Date(state.checkedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : "You're up to date.";
  }
}

/** The desktop app's own settings: what the close button does, and updates. Only offered in the desktop app. */
export function DesktopSection() {
  const { settings, update } = useDesktopSettings();
  const { state, check, install } = useUpdates();
  const busy = state?.status === "checking" || state?.status === "downloading";

  return (
    <>
      <SettingsCard title="Window">
        <SwitchRow
          label="Keep running when closed"
          hint="Closing the window hides Pufferblow to the tray. Quit from the tray icon."
          checked={settings?.closeToTray ?? true}
          onChange={(closeToTray) => void update({ closeToTray })}
        />
        {window.electron?.platform !== "linux" && (
          <SwitchRow
            label="Open at sign-in"
            hint="Start Pufferblow when you sign in to this computer."
            checked={settings?.openAtLogin ?? false}
            onChange={(openAtLogin) => void update({ openAtLogin })}
          />
        )}
      </SettingsCard>

      <SettingsCard title="Updates">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="m-0 text-sm font-medium text-text">Pufferblow {settings?.version}</p>
            <p className="m-0 mt-0.5 text-sm text-text-tertiary" role="status">
              {describe(state)}
            </p>
          </div>
          {state?.status === "ready" ? (
            <Button onClick={() => void install()}>Restart to update</Button>
          ) : (
            <Button variant="secondary" disabled={busy || state?.status === "unsupported"} onClick={() => void check()}>
              Check for updates
            </Button>
          )}
        </div>
        {state?.status === "downloading" && <Progress value={state.percent} aria-label="Download progress" />}
      </SettingsCard>
    </>
  );
}
