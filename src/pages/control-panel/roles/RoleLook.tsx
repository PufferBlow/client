import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { BADGE_GLYPHS, Button, canModerate, GLYPH_NAMES, IMAGE_GLYPH, Input, Label, NEW_BADGE, ProgressBar, type RoleBadgeData, Toggle } from "@pufferblow/spines";
import { FeedbackLine, type Feedback } from "../../../components/settings/SettingsParts";
import { uploadBadgeImage } from "../../../features/admin/api";
import { classifyAuthError } from "../../../utils/authErrors";
import { type RoleDraft, shaped } from "./draft";
import { BadgeColours, Labelled, RolePreview } from "./parts";

/** A role's name and its badge: a colour, and an icon or an uploaded picture. The shape follows what the role can do. */
export function RoleLook({ draft, onChange, readOnly }: { draft: RoleDraft; onChange: (change: Partial<RoleDraft>) => void; readOnly: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const { badge } = draft;
  const set = (change: Partial<RoleBadgeData>) => {
    const { image_url, ...rest } = { ...(badge ?? NEW_BADGE), ...change };
    onChange({ badge: rest.glyph === IMAGE_GLYPH ? { ...rest, image_url } : rest });
  };

  const upload = async (picked: File | undefined) => {
    if (!picked) return;
    setFeedback(null);
    if (!/\.png$/i.test(picked.name) && picked.type !== "image/png") {
      setFeedback({ kind: "error", message: "A badge picture must be a PNG." });
      return;
    }
    if (picked.size > 256 * 1024) {
      setFeedback({ kind: "error", message: "The picture is larger than 256 KB." });
      return;
    }
    setProgress({ loaded: 0, total: picked.size });
    try {
      const url = await uploadBadgeImage(picked, (loaded, total) => setProgress({ loaded, total }));
      set({ glyph: IMAGE_GLYPH, image_url: url });
    } catch (error) {
      setFeedback({ kind: "error", message: classifyAuthError(error, "Couldn't upload the picture. Try again.").message });
    } finally {
      setProgress(null);
      if (file.current) file.current.value = "";
    }
  };

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-8">
        <Label className="flex flex-col gap-2.5 text-sm font-semibold text-text-body">
          Name
          <Input value={draft.name} maxLength={40} disabled={readOnly} onChange={(e) => onChange({ name: e.target.value })} />
        </Label>
        <BadgeColours value={badge?.tone ?? null} onChange={(tone) => set({ tone })} disabled={readOnly} />
        <Labelled label="Icon">
          <div className="grid grid-cols-[repeat(auto-fill,52px)] gap-2">
            {GLYPH_NAMES.map((name) => (
              <Toggle
                key={name}
                type="button"
                aria-label={`Icon: ${name}`}
                title={name}
                disabled={readOnly}
                pressed={badge?.glyph === name}
                onPressedChange={() => set({ glyph: name })}
                className="grid size-[52px] cursor-pointer place-items-center rounded-md border-0 bg-surface-secondary p-0 text-text-body hover:bg-active disabled:cursor-default aria-pressed:bg-text aria-pressed:text-on-primary"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                  <path d={BADGE_GLYPHS[name]} style={{ fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }} />
                </svg>
              </Toggle>
            ))}
          </div>
          {!readOnly && (
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <Button type="button" variant="secondary" disabled={progress !== null} onClick={() => file.current?.click()}>
                <Upload size={16} aria-hidden="true" />
                Upload your own
              </Button>
              <Input variant="plain" ref={file} type="file" hidden accept="image/png,.png" aria-label="Badge picture file" onChange={(e) => void upload(e.target.files?.[0])} />
              <span className="text-sm text-text-tertiary">PNG, 128 × 128, under 256 KB.</span>
              {badge && (
                <Button type="button" variant="ghost" onClick={() => onChange({ badge: null })}>
                  Remove badge
                </Button>
              )}
            </div>
          )}
          {progress && <ProgressBar loaded={progress.loaded} total={progress.total} label="Uploading the badge picture" />}
          <FeedbackLine feedback={feedback} />
        </Labelled>
      </div>
      <div className="flex flex-col gap-5">
        <RolePreview name={draft.name} badge={badge && shaped(badge, draft.privileges)} />
        <p className="m-0 text-sm text-text-tertiary">
          {!badge
            ? "This role has no badge. Pick a colour or an icon to give it one."
            : canModerate(draft.privileges)
              ? "The badge has spines because this role can moderate. Take those permissions away and it goes back to a rounded square."
              : "The badge is a rounded square. It grows spines by itself if you let this role moderate."}
        </p>
      </div>
    </div>
  );
}
