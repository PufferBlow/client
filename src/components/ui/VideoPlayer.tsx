import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Maximize, Minimize, Pause, Play, Volume1, Volume2, VolumeX } from "lucide-react";
import { Button } from "@pufferblow/spines";
import { clock } from "../../lib/clock";
import { PufferLoader } from "./PufferLoader";

const VOLUME_KEY = "pb_video_volume";
const IDLE_MS = 2_500;
const SEEK_SECONDS = 5;
const SPEEDS = [1, 1.25, 1.5, 2, 0.5];

function savedVolume(): number {
  const raw = localStorage.getItem(VOLUME_KEY);
  const value = raw === null ? 1 : Number(raw);
  return value >= 0 && value <= 1 ? value : 1;
}

const control = "grid size-9 shrink-0 place-items-center rounded-md border-0 bg-transparent text-white/85 hover:bg-white/15 hover:text-white";

function Control({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Button variant="plain" type="button" aria-label={label} title={label} onClick={onClick} className={control}>
      {children}
    </Button>
  );
}

/** A thin track that is white up to `value`, with `ahead` (what has loaded) a little lighter than the rest. */
function Track({ label, value, max, ahead = 0, valueText, step, onChange, className }: { label: string; value: number; max: number; ahead?: number; valueText?: string; step: number; onChange: (value: number) => void; className: string }) {
  const part = (n: number) => `${max > 0 ? Math.min(100, (n / max) * 100) : 0}%`;
  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={valueText}
      min={0}
      max={max || 1}
      step={step}
      value={Math.min(value, max || 1)}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ "--at": part(value), "--ahead": part(Math.max(ahead, value)) } as CSSProperties}
      className={`pb-video-track ${className}`}
    />
  );
}

interface Props {
  src: string;
  label: string;
  title?: string;
  autoPlay?: boolean;
  /** Whether it answers the keyboard wherever the focus is (it has the window to itself), not only when it is in it. */
  ownsKeyboard?: boolean;
  /** Whether the left and right arrows seek. Off where they already step through a gallery. */
  arrowsSeek?: boolean;
  onError?: () => void;
  /** The most it may take up, as CSS lengths. */
  maxWidth: string;
  maxHeight: string;
}

/**
 * A video with the app's own controls: play, seek, sound, speed and full screen. They step aside while it plays and
 * come back when the pointer moves. Space or K plays, M mutes, F is full screen.
 */
export function VideoPlayer({ src, label, title, autoPlay = false, ownsKeyboard = false, arrowsSeek = true, onError, maxWidth, maxHeight }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const [volume, setVolume] = useState(savedVolume);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!video.current) return;
    video.current.volume = volume;
    video.current.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const update = () => setFull(document.fullscreenElement !== null && document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  /** Something was touched: show the controls, and hide them again after a while. */
  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), IDLE_MS);
  }, []);
  useEffect(() => () => clearTimeout(idleTimer.current), []);

  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play()?.catch(() => undefined); // refused or interrupted: it simply stays paused
    else v.pause();
  }, []);

  const seek = useCallback((to: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(to, v.duration || 0));
    setTime(v.currentTime);
  }, []);

  const toggleFull = useCallback(() => {
    const change = document.fullscreenElement ? document.exitFullscreen?.() : frame.current?.requestFullscreen?.();
    void change?.catch(() => undefined);
  }, []);

  const changeVolume = (next: number) => {
    setVolume(next);
    setMuted(false);
    try {
      localStorage.setItem(VOLUME_KEY, String(next));
    } catch {
      // Only means the next video starts at full volume.
    }
  };
  const silent = muted || volume === 0;
  const toggleMute = useCallback(() => {
    if (volume === 0) {
      setVolume(1);
      setMuted(false);
    } else setMuted((m) => !m);
  }, [volume]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (!ownsKeyboard && !frame.current?.contains(target)) return;
      if (target?.matches('input:not([type="range"]), textarea, [contenteditable="true"]')) return;
      const key = e.key.toLowerCase();
      if (key === " " && target?.closest("button")) return; // it presses the button
      if (key === " " || key === "k") toggle();
      else if (key === "m") toggleMute();
      else if (key === "f") toggleFull();
      else if (arrowsSeek && (key === "arrowleft" || key === "arrowright") && !target?.matches("input")) seek((video.current?.currentTime ?? 0) + (key === "arrowleft" ? -SEEK_SECONDS : SEEK_SECONDS));
      else return;
      e.preventDefault();
      wake();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ownsKeyboard, arrowsSeek, toggle, toggleMute, toggleFull, seek, wake]);

  const hidden = playing && idle;
  // As large as it fits, but a small clip is at most doubled: past that it is only blur.
  const fit: CSSProperties | undefined = full
    ? undefined
    : size
      ? { width: `max(min(${size.width * 2}px, ${maxWidth}, calc(${maxHeight} * ${size.width / size.height})), min(320px, ${maxWidth}))`, maxHeight }
      : { width: `min(640px, ${maxWidth})`, aspectRatio: "16 / 9", maxHeight };

  return (
    <div
      ref={frame}
      onPointerMove={wake}
      onFocus={wake}
      onPointerLeave={() => setIdle(true)}
      style={fit}
      className={`relative flex items-center justify-center overflow-hidden bg-black text-white ${full ? "size-full" : "rounded-lg"} ${hidden ? "cursor-none" : ""}`}
    >
      <video
        ref={video}
        src={src}
        autoPlay={autoPlay}
        playsInline
        preload="metadata"
        aria-label={label}
        title={title}
        style={full ? undefined : { maxHeight }}
        className={full ? "size-full object-contain" : "block h-full w-full object-contain"}
        onClick={toggle}
        onDoubleClick={toggleFull}
        onPlay={() => {
          setPlaying(true);
          wake();
        }}
        onPause={() => setPlaying(false)}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onLoadedMetadata={(e) => {
          const { videoWidth: width, videoHeight: height } = e.currentTarget;
          if (width && height) setSize({ width, height });
        }}
        onProgress={(e) => {
          const { buffered } = e.currentTarget;
          if (buffered.length) setLoaded(buffered.end(buffered.length - 1));
        }}
        onError={onError}
      />

      {waiting && playing ? (
        <PufferLoader className="pointer-events-none absolute" />
      ) : (
        !playing && (
          <span aria-hidden="true" className="pointer-events-none absolute grid size-16 place-items-center rounded-full bg-black/60">
            <Play size={26} fill="currentColor" className="translate-x-0.5" />
          </span>
        )
      )}

      <div
        className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 to-transparent px-3 pb-2 pt-10 transition-opacity duration-(--motion-base) focus-within:opacity-100 ${hidden ? "opacity-0" : "opacity-100"}`}
      >
        <Track label="Seek" value={time} max={duration} ahead={loaded} step={0.1} valueText={`${clock(time)} of ${clock(duration)}`} onChange={seek} className="w-full" />
        <div className="flex items-center gap-1">
          <Control label={playing ? "Pause" : "Play"} onClick={toggle}>
            {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
          </Control>
          <Control label={silent ? "Unmute" : "Mute"} onClick={toggleMute}>
            {silent ? <VolumeX size={18} /> : volume < 0.5 ? <Volume1 size={18} /> : <Volume2 size={18} />}
          </Control>
          <Track label="Volume" value={silent ? 0 : volume} max={1} step={0.05} valueText={`${Math.round((silent ? 0 : volume) * 100)}%`} onChange={changeVolume} className="w-16" />
          <span className="ml-2 text-xs tabular-nums text-white/85">
            {clock(time)} / {clock(duration)}
          </span>
          <Button variant="plain"
            type="button"
            aria-label={`Speed, now ${speed}×`}
            title="Speed"
            onClick={() => {
              const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1;
              setSpeed(next);
              if (video.current) video.current.playbackRate = next;
            }}
            className={`${control} ml-auto w-auto min-w-9 px-1.5 text-xs font-semibold tabular-nums`}
          >
            {speed}×
          </Button>
          <Control label={full ? "Leave full screen" : "Full screen"} onClick={toggleFull}>
            {full ? <Minimize size={18} /> : <Maximize size={18} />}
          </Control>
        </div>
      </div>
    </div>
  );
}
