import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Hash, Shuffle, Volume2 } from "lucide-react";
import { Button, ErrorState, EXPRESSIONS, LoadingState, NAME_FONTS, SpaceIcon, type Expression, type SpaceIconStyle } from "@pufferblow/spines";
import { Panel } from "../../components/control-panel/Panel";
import { ServerBanner } from "../../components/server/ServerBanner";
import { ServerCard } from "../../components/server/ServerCard";
import { PictureUploader } from "../../components/settings/PictureUploader";
import { Group, Swatches } from "../../components/settings/Pickers";
import { FeedbackLine } from "../../components/settings/SettingsParts";
import { useSave } from "../../components/settings/useSave";
import { ChoiceRow } from "../../components/ui/ChoiceRow";
import { useServerSettingsAdmin } from "../../features/admin/hooks";
import { uploadPicture, type PictureKind } from "../../features/pictures/upload";
import { serverKeys, useServerInfo } from "../../features/server/hooks";
import { serverIdentityId, serverPictures } from "../../features/server/look";
import type { ServerInfo } from "../../features/server/types";
import {
  BANNER_FOCUSES,
  BANNER_HEIGHTS,
  BANNER_LINES,
  BASIC_BANNER_CHOICES,
  ICON_STYLE_CHOICES,
  knowsWholeLook,
  lookChanges,
  NAME_STYLES,
  randomLook,
  SERVER_BANNER_CHOICES,
  serverLookOf,
  THEMES,
  type BannerFill,
  type ServerLook,
  type ServerLookChoice,
} from "../../lib/serverLook";
import { classifyAuthError } from "../../utils/authErrors";

/** The panel's own surface, for the ring around a picked colour. */
const GROUND = "var(--color-background-secondary)";
const PICKED = "aria-pressed:shadow-[0_0_0_2px_var(--color-background-secondary),0_0_0_4px_var(--color-text)]";

const FILLS: ReadonlyArray<{ value: BannerFill; label: string }> = [
  { value: "solid", label: "One colour" },
  { value: "gradient", label: "Two colours" },
];
const FACE_LABELS: Record<Expression, string> = { default: "Puffer", happy: "Happy", wink: "Wink", sleepy: "Sleepy", surprised: "Surprised", grumpy: "Grumpy" };

/** The top of the channel list as members will have it, with a few rows under it to show the colours at work. */
function SidebarPreview({ info, look, picture }: { info: ServerInfo; look: ServerLook; picture: string | null }) {
  const rows = [
    { name: "general", icon: Hash, selected: true },
    { name: "announcements", icon: Hash },
    { name: "Lounge", icon: Volume2 },
  ];
  return (
    <div role="group" aria-label="Preview of the channel list" className="overflow-hidden rounded-lg bg-background-secondary" style={look.sidebar}>
      <ServerBanner look={look} picture={picture} name={info.server_name} address={info.server_id} info={info} />
      <div aria-hidden="true" className="flex flex-col gap-px px-2 pb-3 pt-2">
        {rows.map(({ name, icon: Icon, selected }) => (
          <span key={name} className={`flex h-8 items-center gap-2 rounded-sm px-2.5 text-sm ${selected ? "bg-surface-tertiary font-semibold text-text" : "font-medium text-text-tertiary"}`}>
            <Icon size={16} />
            {name}
          </span>
        ))}
      </div>
    </div>
  );
}

function IconChoice({ label, selected, onPick, children }: { label: string; selected: boolean; onPick: () => void; children: ReactNode }) {
  return (
    <Button
      variant="plain"
      type="button"
      aria-label={`Icon style: ${label}`}
      aria-pressed={selected}
      title={label}
      onClick={onPick}
      className={`cursor-pointer rounded-[16px] border-0 bg-transparent p-0 ${PICKED}`}
    >
      {children}
    </Button>
  );
}

function Editor({ info }: { info: ServerInfo }) {
  const queryClient = useQueryClient();
  const admin = useServerSettingsAdmin();
  const { run, loading, feedback } = useSave("Look saved.");
  const saved = info.look ?? {};
  // Only what was changed here is kept, over whatever the server holds, so a refetch never undoes a choice in progress.
  const [edits, setEdits] = useState<ServerLookChoice>({});
  const choice: ServerLookChoice = { ...saved, ...edits };
  const changes = lookChanges(saved, choice);
  const changed = Object.keys(changes).length > 0;
  const nothingChosen = Object.values(choice).every((value) => value == null);
  const whole = knowsWholeLook(info.look);

  const id = serverIdentityId(info);
  const look = serverLookOf(id, choice);
  const pictures = serverPictures(info);
  const set = (change: ServerLookChoice) => setEdits((current) => ({ ...current, ...change }));

  // An older look may hold the gradient as a pattern of its own; choosing here splits it into a pattern and a fill.
  const pickPattern = (banner_pattern: ServerLookChoice["banner_pattern"]) => set(whole ? { banner_pattern, banner_fill: look.bannerFill } : { banner_pattern });
  const pickFill = (banner_fill: BannerFill) => set({ banner_fill, ...(look.bannerPattern === "duo" ? { banner_pattern: "plain" } : {}) });
  const pattern = whole && look.bannerPattern === "duo" ? "plain" : look.bannerPattern;
  const pickIcon = (icon_style: SpaceIconStyle) => set(whole ? { icon_style, icon_face: null } : { icon_style });
  const twoColours = look.bannerFill === "gradient" || look.theme === "duo";

  const save = () =>
    run(async () => {
      await admin.appearance.mutateAsync({ look: changes });
      queryClient.setQueryData<ServerInfo>(serverKeys.info, (old) => (old ? { ...old, look: { ...old.look, ...changes } as ServerLookChoice } : old));
      setEdits({});
    });

  // A picture is a file, so it goes up on its own and everything that shows the server follows at once.
  const sendPicture = (kind: PictureKind) => async (file: File, onProgress: (loaded: number, total: number) => void) => {
    const url = await uploadPicture("server", kind, file, onProgress);
    if (!url) return;
    const fields = kind === "avatar" ? { avatar_url: url, avatar_kind: "image" } : { banner_url: url, banner_kind: "image" };
    queryClient.setQueryData<ServerInfo>(serverKeys.info, (old) => (old ? { ...old, ...fields } : old));
  };
  const revertPicture = (kind: PictureKind) => () =>
    admin.appearance.mutateAsync(kind === "avatar" ? { avatar_kind: "identicon" } : { banner_kind: "default" }).then(() => undefined);

  return (
    <div className="grid flex-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Panel
          title="Colours"
          action={
            whole && (
              <Button size="sm" variant="secondary" onClick={() => setEdits((current) => ({ ...current, ...randomLook({ ...saved, ...current }) }))}>
                <Shuffle size={13} aria-hidden="true" />
                Surprise me
              </Button>
            )
          }
        >
          <div className="flex flex-col gap-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <Group label="Colour">
                <Swatches label="Colour" value={look.tone} ground={GROUND} onChange={(tone) => set({ tone })} />
              </Group>
              {twoColours && (
                <Group label="Second colour">
                  <Swatches label="Second colour" value={look.tone2} ground={GROUND} onChange={(tone2) => set({ tone2 })} />
                </Group>
              )}
            </div>
            {whole && (
              <Group label="Channel list">
                <ChoiceRow label="Channel list" value={look.theme} onChange={(theme) => set({ theme })} options={THEMES} />
              </Group>
            )}
          </div>
        </Panel>

        <Panel title="Banner">
          <div className="flex flex-col gap-6">
            <PictureUploader
              label="Banner"
              hideLabel
              kind="banner"
              current={pictures.banner}
              custom={pictures.banner !== null}
              upload={sendPicture("banner")}
              revert={revertPicture("banner")}
              maxMb={info.max_image_size}
              hint="It takes the place of the pattern."
            />
            {pictures.banner && whole && (
              <Group label="Part of the picture to keep in view">
                <ChoiceRow label="Part of the picture to keep in view" value={look.bannerFocus} onChange={(banner_focus) => set({ banner_focus })} options={BANNER_FOCUSES} />
              </Group>
            )}
            {!pictures.banner && (
              <>
                <Group label="Pattern">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
                    {(whole ? SERVER_BANNER_CHOICES : BASIC_BANNER_CHOICES).map((option) => (
                      <Button
                        variant="plain"
                        key={option.id}
                        type="button"
                        aria-label={`Banner: ${option.label}`}
                        aria-pressed={pattern === option.id}
                        onClick={() => pickPattern(option.id)}
                        className={`relative flex h-16 cursor-pointer items-end overflow-hidden rounded-md border-0 p-1.5 text-left ${PICKED}`}
                        style={{ background: serverLookOf(id, { ...choice, banner_pattern: option.id, banner_fill: look.bannerFill }).banner("85% 30%") }}
                      >
                        <span className="rounded-[5px] bg-black/70 px-1.5 py-[3px] text-xs font-semibold leading-none text-text">{option.label}</span>
                      </Button>
                    ))}
                  </div>
                </Group>
                {whole && (
                  <Group label="Drawn on">
                    <ChoiceRow label="Drawn on" value={look.bannerFill} onChange={pickFill} options={FILLS} />
                  </Group>
                )}
              </>
            )}
            {whole && (
              <div className="grid gap-6 xl:grid-cols-2">
                <Group label="Height">
                  <ChoiceRow label="Height" value={look.bannerHeight} onChange={(banner_height) => set({ banner_height })} options={BANNER_HEIGHTS} />
                </Group>
                <Group label="Under the name">
                  <ChoiceRow label="Under the name" value={look.bannerLine} onChange={(banner_line) => set({ banner_line })} options={BANNER_LINES} />
                </Group>
              </div>
            )}
          </div>
        </Panel>

        {whole && (
          <Panel title="Name">
            <div className="grid gap-2.5 sm:grid-cols-3">
              {NAME_FONTS.map((font) => (
                <Button
                  variant="plain"
                  key={font.id}
                  type="button"
                  aria-label={`Name style: ${font.label}`}
                  aria-pressed={look.nameFont === font.id}
                  onClick={() => set({ name_font: font.id })}
                  className={`flex h-14 min-w-0 cursor-pointer items-center justify-center rounded-md border-0 bg-surface-secondary px-3 text-text hover:bg-surface-tertiary ${PICKED}`}
                >
                  <span className="truncate text-xl" style={NAME_STYLES[font.id]}>
                    {info.server_name}
                  </span>
                </Button>
              ))}
            </div>
          </Panel>
        )}

        <Panel title="Icon">
          <div className="flex flex-col gap-6">
            <PictureUploader
              label="Icon"
              hideLabel
              kind="avatar"
              current={pictures.avatar}
              custom={pictures.avatar !== null}
              upload={sendPicture("avatar")}
              revert={revertPicture("avatar")}
              maxMb={info.max_image_size}
              hint="It takes the place of the drawn icon."
            />
            {!pictures.avatar && (
              <Group label="Drawn icon">
                <div className="flex flex-wrap gap-3">
                  {ICON_STYLE_CHOICES.map((option) => (
                    <IconChoice key={option.id} label={option.label} selected={!look.icon.face && look.icon.iconStyle === option.id} onPick={() => pickIcon(option.id)}>
                      <SpaceIcon id={id} name={info.server_name} look={{ iconStyle: option.id, tone: look.tone }} size={56} radius={16} />
                    </IconChoice>
                  ))}
                  {whole &&
                    EXPRESSIONS.map((face) => (
                      <IconChoice key={face} label={FACE_LABELS[face]} selected={look.icon.face === face} onPick={() => set({ icon_face: face })}>
                        <SpaceIcon id={id} name={info.server_name} look={{ tone: look.tone, face }} size={56} radius={16} />
                      </IconChoice>
                    ))}
                </div>
              </Group>
            )}
          </div>
        </Panel>
      </div>

      <div className="flex min-w-0 flex-col gap-3 max-lg:order-first lg:sticky lg:top-0">
        {/* Above the previews, so a short window never pushes it out of reach. */}
        <div className="flex flex-wrap items-center gap-2">
          <Button loading={loading} disabled={!changed} onClick={() => void save()}>
            Save look
          </Button>
          {changed ? (
            <Button variant="secondary" onClick={() => setEdits({})}>
              Undo changes
            </Button>
          ) : (
            <Button
              variant="secondary"
              disabled={nothingChosen}
              title="Back to what the server's address gives it"
              onClick={() => setEdits(Object.fromEntries(Object.keys(saved).map((key) => [key, null])) as ServerLookChoice)}
            >
              Reset look
            </Button>
          )}
        </div>
        <FeedbackLine feedback={feedback} />
        <SidebarPreview info={info} look={look} picture={pictures.banner} />
        <ServerCard
          className="rounded-xl max-lg:hidden"
          label="Preview of the server"
          id={id}
          name={info.server_name}
          address={info.server_id}
          look={look}
          avatar={pictures.avatar}
          banner={pictures.banner}
          info={info}
          description={info.server_description}
        />
      </div>
    </div>
  );
}

/** How the server looks to everyone on it. Pictures are sent when chosen; the rest is saved together. */
export function AppearanceSection() {
  const { data, isPending, error, refetch } = useServerInfo();
  if (isPending) return <LoadingState message="Loading the look…" shape="form" />;
  if (error || !data) return <ErrorState title="Couldn't load the look" message={classifyAuthError(error, "Try again.").message} onRetry={() => void refetch()} />;
  return <Editor info={data} />;
}
