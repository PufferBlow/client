import { useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Shuffle } from "lucide-react";
import {
  AvatarFrame,
  BANNER_FOCUSES,
  Button,
  CARD_EFFECTS,
  CardEffect,
  DEFAULT_SETTINGS,
  EXPRESSIONS,
  fishUrl,
  Input,
  Label,
  LIMITS,
  LOOK_PRESETS,
  lookOf,
  NAME_EFFECTS,
  NAMEPLATES,
  type ProfileLink,
  type ProfileSettings,
  settingsOf,
  settingsPatch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@pufferblow/spines";
import { LinksEditor } from "../../components/settings/LinksEditor";
import { Chip, Group } from "../../components/settings/Pickers";
import { PictureUploader } from "../../components/settings/PictureUploader";
import { ChoiceTile, TileGrid, ToneDots } from "../../components/settings/ProfilePickers";
import { FeedbackLine, SwitchRow } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { PRESENCE } from "../../features/members/presence";
import { uploadPicture, type PictureKind } from "../../features/pictures/upload";
import { updateAbout, updateAppearance, updateProfileText, updateStatus } from "../../features/users/api";
import { userKeys } from "../../features/users/hooks";
import { choicesFor, surprise } from "../../features/users/profileChoices";
import { linksToSave } from "../../features/users/profileLinks";
import type { PresenceStatus, UserProfile } from "../../features/users/types";
import { resolveAssetUrl } from "../../services/authed";
import { ProfilePreview } from "./ProfilePreview";

const STATUSES: ReadonlyArray<{ id: PresenceStatus; label: string }> = [
  { id: "online", label: "Online" },
  { id: "idle", label: "Idle" },
  { id: "dnd", label: "Do not disturb" },
  { id: "offline", label: "Invisible" },
];

const TABS = [
  { id: "basics", label: "Basics" },
  { id: "look", label: "Look" },
  { id: "avatar", label: "Avatar" },
  { id: "card", label: "Banner and card" },
  { id: "name", label: "Name" },
] as const;

const inputClass =
  "h-10 w-full min-w-0 rounded-md border-0 bg-surface-tertiary px-3 text-sm text-text outline-none placeholder:text-text-muted focus:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-text)]";

/** A text field under its label. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Label className="flex flex-col gap-2.5">
      <span className="pb-section-label text-text-tertiary">{label}</span>
      {children}
    </Label>
  );
}

/** What has been typed or picked and not saved. Anything absent is still as saved. */
interface Edits {
  pronouns?: string;
  customStatus?: string;
  about?: string;
  status?: PresenceStatus;
  /** The rows of the links editor, half-typed ones included. */
  links?: ProfileLink[];
  settings?: ProfileSettings;
}

/**
 * The profile editor: tabs of choices, each shown as what it does, beside the profile as others will see it.
 * Nothing but an uploaded picture is saved until "Save profile".
 */
export function CustomizeProfile({ profile }: { profile: UserProfile }) {
  const queryClient = useQueryClient();
  const saved = useMemo(() => settingsOf(profile), [profile]);
  const choices = useMemo(() => choicesFor(profile), [profile]);
  const [edits, setEdits] = useState<Edits>({});
  const { run, loading, feedback } = useSave("Profile saved.");
  const edit = (change: Edits) => setEdits((old) => ({ ...old, ...change }));

  const pronouns = edits.pronouns ?? profile.pronouns ?? "";
  const customStatus = edits.customStatus ?? profile.custom_status ?? "";
  const about = edits.about ?? profile.about ?? "";
  const status = edits.status ?? profile.status;
  const linkRows = edits.links ?? saved.links;
  const links = linksToSave(linkRows);

  const chosen = edits.settings ?? saved;
  const draft: ProfileSettings = { ...chosen, links: links ?? saved.links };
  const change = (settings: Partial<ProfileSettings>) => edit({ settings: { ...chosen, ...settings } });
  const set = <K extends keyof ProfileSettings>(key: K, value: ProfileSettings[K]) => change({ [key]: value });

  const patch = settingsPatch(saved, draft);
  const text = {
    ...(pronouns.trim() !== (profile.pronouns ?? "") && { pronouns: pronouns.trim() }),
    ...(customStatus.trim() !== (profile.custom_status ?? "") && { custom_status: customStatus.trim() }),
  };
  const aboutChanged = about.trim() !== (profile.about ?? "");
  const statusChanged = status !== profile.status;
  const changed = Object.keys(patch).length > 0 || Object.keys(text).length > 0 || aboutChanged || statusChanged || links === null;

  // The preview wears what is being chosen. An uploaded picture is left alone.
  const preview: UserProfile = { ...profile, pronouns: pronouns.trim() || null, custom_status: customStatus.trim() || null, about: about.trim() || null, status };
  const look = lookOf(preview, draft);
  const drawnAvatar = profile.avatar_kind !== "image";
  const drawnBanner = profile.banner_kind !== "image";
  const avatarSrc = drawnAvatar ? fishUrl(look.expression, look.tone) : undefined;
  const face = avatarSrc ?? resolveAssetUrl(profile.avatar_url);

  /** Everything that shows this person follows at once, without waiting for the instance to answer again. */
  const showAs = (fields: Partial<UserProfile>) => {
    queryClient.setQueryData<UserProfile>(userKeys.profile, (old) => (old ? { ...old, ...fields } : old));
    queryClient.setQueryData<UserProfile[]>(userKeys.list, (old) => old?.map((u) => (u.user_id === profile.user_id ? { ...u, ...fields } : u)));
  };

  const save = async () => {
    const ok = await run(async () => {
      if (Object.keys(text).length > 0) await updateProfileText(text);
      if (aboutChanged) await updateAbout(about.trim());
      if (statusChanged) await updateStatus(status);
      if (Object.keys(patch).length > 0) await updateAppearance({ profileSettings: patch });
    });
    if (!ok) return;
    showAs({ pronouns: preview.pronouns, custom_status: preview.custom_status, about: preview.about, status, profile_settings: { ...profile.profile_settings, ...patch, sections: draft.sections } });
    setEdits({});
    // The instance's own copy brings the default art it moved to the new face and colour.
    await Promise.all([queryClient.invalidateQueries({ queryKey: userKeys.profile }), queryClient.invalidateQueries({ queryKey: userKeys.list })]);
  };

  // A picture goes up the moment it is chosen (it is a file, not a setting). The reply has its address; refetching now
  // could bring back a copy the instance has cached.
  const sendPicture = (kind: PictureKind) => async (file: File, onProgress: (loaded: number, total: number) => void) => {
    const url = await uploadPicture("profile", kind, file, onProgress);
    if (url) showAs(kind === "avatar" ? { avatar_url: url, avatar_kind: "image" } : { banner_url: url, banner_kind: "image" });
  };
  const revertPicture = (kind: PictureKind) => async () => {
    await updateAppearance(kind === "avatar" ? { avatarKind: "identicon" } : { bannerKind: "default" });
    showAs(kind === "avatar" ? { avatar_kind: "identicon" } : { banner_kind: "default" });
  };

  /** The look goes back to the one the handle gives. What the person wrote is theirs and stays. */
  const resetLook = () => edit({ settings: { ...DEFAULT_SETTINGS, links: saved.links, sections: { ...DEFAULT_SETTINGS.sections } } });

  return (
    <section aria-label="Customize your profile" className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-6">
        <Tabs defaultValue="basics" className="flex flex-col gap-7">
          <TabsList aria-label="Profile settings" className="gap-x-5 overflow-x-auto border-b border-border-secondary">
            {TABS.map((tab) => (
              <TabsTrigger
                key={tab.id}
                value={tab.id}
                variant="plain"
                className="shrink-0 cursor-pointer whitespace-nowrap border-0 border-b-2 border-transparent bg-transparent px-0 pb-2.5 pt-1 text-sm font-medium text-text-tertiary outline-none hover:text-text focus-visible:text-text focus-visible:underline data-[state=active]:border-text data-[state=active]:text-text"
              >
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="basics" className="flex flex-col gap-7">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
              <Field label="Custom status">
                <Input variant="plain" className={inputClass} value={customStatus} maxLength={LIMITS.custom_status} placeholder="What are you up to?" onChange={(e) => edit({ customStatus: e.target.value })} />
              </Field>
              <Field label="Pronouns">
                <Input variant="plain" className={inputClass} value={pronouns} maxLength={LIMITS.pronouns} placeholder="they/them" onChange={(e) => edit({ pronouns: e.target.value })} />
              </Field>
            </div>
            <Field label="About me">
              <span className="relative block">
                <Textarea
                  variant="plain"
                  value={about}
                  maxLength={LIMITS.about}
                  rows={4}
                  placeholder="Say a little about yourself. **Bold**, *italic* and links work here."
                  onChange={(e) => edit({ about: e.target.value })}
                  className="block w-full resize-none rounded-md border-0 bg-surface-tertiary px-3 pb-7 pt-2.5 text-sm leading-normal text-text outline-none placeholder:text-text-muted focus:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-text)]"
                />
                <span aria-hidden="true" className="absolute bottom-2 right-3 text-xs tabular-nums text-text-muted">
                  {about.length}/{LIMITS.about}
                </span>
              </span>
            </Field>
            {choices.rich && (
              <Group label="Links">
                <LinksEditor rows={linkRows} onChange={(rows) => edit({ links: rows })} />
              </Group>
            )}
            <Group label="Presence">
              <div className="flex flex-wrap gap-1.5">
                {STATUSES.map((st) => (
                  <Chip key={st.id} selected={status === st.id} onClick={() => edit({ status: st.id })}>
                    <span aria-hidden="true" className="size-2 rounded-full" style={{ background: PRESENCE[st.id].color }} />
                    {st.label}
                  </Chip>
                ))}
              </div>
            </Group>
            <Group label="Show on your profile">
              <div className="flex flex-col gap-4">
                <SwitchRow label="Roles" checked={draft.sections.badges} onChange={(on) => set("sections", { ...draft.sections, badges: on })} />
                <SwitchRow label="Home server on the small card" checked={draft.sections.accounts} onChange={(on) => set("sections", { ...draft.sections, accounts: on })} />
              </div>
            </Group>
          </TabsContent>

          <TabsContent value="look" className="flex flex-col gap-7">
            {choices.rich && (
              <Group label="Start from a look">
                <TileGrid min={132}>
                  {LOOK_PRESETS.map((preset) => {
                    const whole = { ...chosen, ...preset.settings };
                    const its = lookOf(preview, whole);
                    return (
                      <ChoiceTile
                        key={preset.id}
                        label={preset.label}
                        name={`Look: ${preset.label}`}
                        selected={Object.keys(settingsPatch(chosen, whole)).length === 0}
                        onSelect={() => change(preset.settings)}
                        className="h-[92px] border border-border-secondary"
                        style={{ background: its.cardBackground }}
                      >
                        <span className="absolute inset-x-0 top-0 h-9" style={{ background: its.banner }} />
                        <span className="absolute left-3 top-4 size-9">
                          <AvatarFrame frame={its.settings.frame} colour={its.hex} colour2={its.hex2} outline={its.cardTop} />
                          <img src={drawnAvatar ? fishUrl(its.expression, its.tone) : face} alt="" className="relative size-9 rounded-full object-cover" style={{ boxShadow: its.ringSmall === "none" ? undefined : `0 0 0 2px ${its.cardTop}` }} />
                        </span>
                        <span className="absolute bottom-2.5 left-3 max-w-[calc(100%-24px)] truncate" style={{ font: its.nameStyle.fontSmall, letterSpacing: its.nameStyle.letterSpacing, textTransform: its.nameStyle.textTransform, ...its.namePaint }}>
                          {profile.username}
                        </span>
                      </ChoiceTile>
                    );
                  })}
                </TileGrid>
              </Group>
            )}
            <Group label="Colour">
              <ToneDots label="Colour" tones={choices.tones} value={look.tone} onChange={(tone) => set("tone", tone)} />
            </Group>
            <Group label="Second colour">
              <ToneDots label="Second colour" tones={choices.tones} value={look.tone2} onChange={(tone) => set("tone2", tone)} />
              <p className="pb-meta m-0">It joins the first one in two-colour banners, frames, cards and names.</p>
            </Group>
            <Group label="Motion">
              <SwitchRow
                label="Let my profile move"
                hint="Your avatar puffs up when someone points at it, and card effects drift. It stays still for anyone who asked their device for less motion."
                checked={draft.motion === "puff"}
                onChange={(on) => set("motion", on ? "puff" : "still")}
              />
            </Group>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => edit({ settings: surprise(chosen, choices) })}>
                <Shuffle size={14} aria-hidden="true" />
                Surprise me
              </Button>
              <Button size="sm" variant="secondary" onClick={resetLook}>
                <RotateCcw size={14} aria-hidden="true" />
                Back to the default look
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="avatar" className="flex flex-col gap-7">
            <PictureUploader label="Avatar" kind="avatar" current={resolveAssetUrl(profile.avatar_url)} custom={!drawnAvatar} upload={sendPicture("avatar")} revert={revertPicture("avatar")} hint="It shows beside everything you say." />
            {drawnAvatar && (
              <Group label="Face">
                <div className="flex flex-wrap gap-3">
                  {EXPRESSIONS.map((expression) => (
                    <Button
                      variant="plain"
                      key={expression}
                      type="button"
                      aria-label={`Face: ${expression}`}
                      aria-pressed={look.expression === expression}
                      title={expression}
                      onClick={() => set("expression", expression)}
                      className="cursor-pointer rounded-full border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus aria-pressed:shadow-[0_0_0_3px_var(--color-surface),0_0_0_5px_var(--color-text)]"
                    >
                      <img src={fishUrl(expression, look.tone)} alt="" width={52} height={52} className="block size-13" />
                    </Button>
                  ))}
                </div>
              </Group>
            )}
            <Group label="Frame">
              <TileGrid>
                {choices.frames.map((frame) => (
                  <ChoiceTile key={frame.id} label={frame.label} selected={draft.frame === frame.id} onSelect={() => set("frame", frame.id)} className="h-24">
                    <span className="relative size-12">
                      <AvatarFrame frame={frame.id} colour={look.hex} colour2={look.hex2} />
                      <img src={face} alt="" className="relative size-12 rounded-full object-cover" style={{ boxShadow: lookOf(preview, { ...draft, frame: frame.id }).ring.replaceAll(look.cardTop, "var(--color-surface-secondary)").replaceAll("6px", "3px").replaceAll("8px", "6px") }} />
                    </span>
                  </ChoiceTile>
                ))}
              </TileGrid>
            </Group>
          </TabsContent>

          <TabsContent value="card" className="flex flex-col gap-7">
            <PictureUploader label="Banner" kind="banner" current={resolveAssetUrl(profile.banner_url)} custom={!drawnBanner} upload={sendPicture("banner")} revert={revertPicture("banner")} hint="It fills the top of your card." />
            {!drawnBanner && choices.rich && (
              <Group label="Keep in view">
                <div className="flex flex-wrap gap-1.5">
                  {BANNER_FOCUSES.map((focus) => (
                    <Chip key={focus.id} selected={draft.banner_focus === focus.id} onClick={() => set("banner_focus", focus.id)}>
                      {focus.label}
                    </Chip>
                  ))}
                </div>
              </Group>
            )}
            {drawnBanner && (
              <Group label="Banner art">
                <TileGrid min={132}>
                  {choices.banners.map((banner) => (
                    <ChoiceTile
                      key={banner.id}
                      label={banner.label}
                      name={`Banner: ${banner.label}`}
                      selected={look.bannerPattern === banner.id}
                      onSelect={() => set("banner_pattern", banner.id)}
                      style={{ background: lookOf(preview, { ...draft, banner_pattern: banner.id }).banner }}
                    />
                  ))}
                </TileGrid>
              </Group>
            )}
            <Group label="Card background">
              <TileGrid>
                {choices.themes.map((theme) => (
                  <ChoiceTile key={theme.id} label={theme.label} selected={draft.card_theme === theme.id} onSelect={() => set("card_theme", theme.id)} style={{ background: lookOf(preview, { ...draft, card_theme: theme.id }).cardBackground }} className="h-16 border border-border-secondary" />
                ))}
              </TileGrid>
            </Group>
            {choices.rich && (
              <Group label="Card effect">
                <TileGrid min={132}>
                  {CARD_EFFECTS.map((effect) => (
                    <ChoiceTile key={effect.id} label={effect.label} name={`Effect: ${effect.label}`} selected={draft.card_effect === effect.id} onSelect={() => set("card_effect", effect.id)} className="h-20" style={{ background: look.cardBackground }}>
                      <CardEffect effect={effect.id} colour={look.hex} colour2={look.hex2} still={draft.motion === "still"} centre={{ x: 24, y: 60 }} />
                    </ChoiceTile>
                  ))}
                </TileGrid>
              </Group>
            )}
          </TabsContent>

          <TabsContent value="name" className="flex flex-col gap-7">
            <Group label="Font">
              <TileGrid min={132}>
                {choices.fonts.map((font) => {
                  const style = lookOf(preview, { ...draft, name_font: font.id }).nameStyle;
                  return (
                    <ChoiceTile key={font.id} label={font.label} selected={draft.name_font === font.id} onSelect={() => set("name_font", font.id)}>
                      <span className="max-w-full truncate px-2 text-text" style={{ font: style.font.replace(/\d+px/, "20px"), letterSpacing: style.letterSpacing, textTransform: style.textTransform }}>
                        {profile.username}
                      </span>
                    </ChoiceTile>
                  );
                })}
              </TileGrid>
            </Group>
            {choices.rich && (
              <>
                <Group label="Name effect">
                  <TileGrid min={132}>
                    {NAME_EFFECTS.map((effect) => {
                      const its = lookOf(preview, { ...draft, name_effect: effect.id });
                      return (
                        <ChoiceTile key={effect.id} label={effect.label} name={`Name: ${effect.label}`} selected={draft.name_effect === effect.id} onSelect={() => set("name_effect", effect.id)}>
                          <span className="max-w-full truncate px-2 text-text" style={{ font: its.nameStyle.font.replace(/\d+px/, "20px"), letterSpacing: its.nameStyle.letterSpacing, textTransform: its.nameStyle.textTransform, ...its.namePaint }}>
                            {profile.username}
                          </span>
                        </ChoiceTile>
                      );
                    })}
                  </TileGrid>
                </Group>
                <Group label="Behind your name in the member list">
                  <TileGrid min={132}>
                    {NAMEPLATES.map((plate) => (
                      <ChoiceTile key={plate.id} label={plate.label} name={`Nameplate: ${plate.label}`} selected={draft.nameplate === plate.id} onSelect={() => set("nameplate", plate.id)} className="h-12">
                        <span className="absolute inset-0 opacity-45" style={{ background: lookOf(preview, { ...draft, nameplate: plate.id }).nameplate ?? undefined, maskImage: "linear-gradient(90deg, transparent 25%, black)", WebkitMaskImage: "linear-gradient(90deg, transparent 25%, black)" }} />
                      </ChoiceTile>
                    ))}
                  </TileGrid>
                </Group>
              </>
            )}
          </TabsContent>
        </Tabs>

        {!choices.rich && <p className="pb-meta m-0">Your server is on an older version, so card effects, name effects, links and some frames are not available yet.</p>}

        <div className="sticky -bottom-8 z-10 -mx-2 flex flex-wrap items-center gap-3 border-t border-border-secondary bg-surface px-2 py-4">
          <Button onClick={save} loading={loading} disabled={!changed || links === null}>
            Save profile
          </Button>
          {changed && !loading && (
            <Button variant="secondary" onClick={() => setEdits({})}>
              Discard changes
            </Button>
          )}
          <FeedbackLine feedback={feedback} />
        </div>
      </div>

      <div className="min-w-0 lg:sticky lg:top-0">
        <ProfilePreview profile={preview} draft={draft} avatarSrc={avatarSrc} />
      </div>
    </section>
  );
}
