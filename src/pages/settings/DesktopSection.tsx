import { useState } from "react";
import { Button, Progress } from "@pufferblow/spines";
import { FeedbackLine, SettingsCard, SwitchRow, type Feedback } from "../../components/settings/SettingsParts";
import { useDesktopSettings, useUpdates } from "../../features/desktop/hooks";
import { OverlayCard } from "./OverlayCard";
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

/** The log files: where they are, a copy to send to someone, and whether they hold every detail. */
function LogsCard({ detailed, onDetailedChange }: { detailed: boolean; onDetailedChange: (detailed: boolean) => void }) {
  const [feedback, setFeedback] = useState<Feedback>(null);
  const save = async () => {
    setFeedback(null);
    try {
      if (await window.electron?.logs.save()) setFeedback({ kind: "success", message: "Logs saved." });
    } catch {
      setFeedback({ kind: "error", message: "Couldn't save the logs there. Try another folder." });
    }
  };

  return (
    <SettingsCard
      title="Logs"
      description="A record of what the app did and what went wrong, for finding the cause of a problem. It stays on this computer. It includes server addresses and account names, but not messages, passwords or sign-in tokens."
    >
      <SwitchRow
        label="Detailed logs"
        hint="Also record every request and live update. Turn this on before repeating a problem."
        checked={detailed}
        onChange={onDetailedChange}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => void window.electron?.logs.openFolder()}>
          Open log folder
        </Button>
        <Button variant="secondary" onClick={() => void save()}>
          Save a copy…
        </Button>
        <FeedbackLine feedback={feedback} />
      </div>
    </SettingsCard>
  );
}

/** The desktop app's own settings: what the close button does, voice over a game, updates and logs. Only offered in the desktop app. */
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

      {settings && <OverlayCard settings={settings} update={update} />}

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

      <LogsCard detailed={settings?.detailedLogs ?? false} onDetailedChange={(detailedLogs) => void update({ detailedLogs })} />
    </>
  );
}
