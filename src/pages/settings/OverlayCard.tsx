import { useEffect, useState } from "react";
import { SettingsCard, SwitchRow } from "../../components/settings/SettingsParts";
import { ShortcutField } from "../../components/settings/ShortcutField";
import type { DesktopSettings } from "../../../electron/desktopSettings";
import type { ShortcutSetting } from "../../../electron/overlayWindow";

const SHORTCUTS: { name: ShortcutSetting; label: string; hint: string }[] = [
  { name: "shortcutMute", label: "Mute or unmute", hint: "Turns your microphone off and on." },
  { name: "shortcutDeafen", label: "Deafen or undeafen", hint: "Turns off what you hear, and your microphone with it." },
  { name: "shortcutOverlay", label: "Overlay controls", hint: "Opens the overlay's buttons over your game, and closes them again." },
];

/** Voice while another program is in front: the overlay, and the shortcuts that work everywhere. */
export function OverlayCard({ settings, update }: { settings: DesktopSettings; update: (patch: Partial<DesktopSettings>) => Promise<void> }) {
  const [refused, setRefused] = useState<ShortcutSetting[]>([]);
  const { shortcutMute, shortcutDeafen, shortcutOverlay } = settings;
  useEffect(() => {
    let live = true;
    void window.electron?.voice.refusedShortcuts().then((names) => live && setRefused(names));
    return () => {
      live = false;
    };
  }, [shortcutMute, shortcutDeafen, shortcutOverlay]);

  return (
    <>
      <SettingsCard title="In-game overlay" description="See who is in your voice channel, and who is talking, on top of your game. Games in exclusive full screen cover it, so set the game to borderless or windowed.">
        <SwitchRow
          label="Show the overlay"
          hint="While you're in a voice channel and Pufferblow isn't the window in front."
          checked={settings.overlay}
          onChange={(overlay) => void update({ overlay })}
        />
        {settings.overlay && (
          <SwitchRow
            label="Only show who is talking"
            hint="You also stay in view while you're muted."
            checked={settings.overlayOnlySpeaking}
            onChange={(overlayOnlySpeaking) => void update({ overlayOnlySpeaking })}
          />
        )}
      </SettingsCard>
      <SettingsCard title="Voice shortcuts" description="These work in any program while you're in a voice channel.">
        {SHORTCUTS.filter(({ name }) => settings.overlay || name !== "shortcutOverlay").map(({ name, label, hint }) => (
          <ShortcutField
            key={name}
            label={label}
            hint={hint}
            value={settings[name]}
            problem={refused.includes(name) ? "Another program uses these keys. Choose different ones." : undefined}
            onChange={(shortcut) => {
              const other = SHORTCUTS.find((s) => s.name !== name && settings[s.name] === shortcut);
              if (shortcut && other) return `Those keys are already used for “${other.label}”.`;
              void update({ [name]: shortcut });
            }}
          />
        ))}
      </SettingsCard>
    </>
  );
}
