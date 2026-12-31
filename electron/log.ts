import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from "fs";
import { join } from "path";
import { redactText, toLogText } from "../src/lib/redact";

/**
 * The desktop app's log: plain text files in the app's log folder, one event per line as
 * `time LEVEL [area] message`. The main process and the page (`src/lib/logger.ts`) write to the same file, so it reads
 * in the order things happened. The newest is `pufferblow.log`; when it is full it becomes `pufferblow.1.log`, and the
 * oldest is deleted, so the logs never take more than `maxBytes * files`.
 */

export type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const isLevel = (value: unknown): value is Level => typeof value === "string" && Object.hasOwn(ORDER, value);

export interface LogFileOptions {
  directory: string;
  /** Written as `~`, so the log does not carry the name of the person's account on this computer. */
  home?: string;
  level?: Level;
  maxBytes?: number;
  files?: number;
  /** Lines let through in one second; a loop that logs must not fill the disk or slow the app. */
  linesPerSecond?: number;
  /** Also given each line, e.g. to print it in the terminal of a run from source. */
  echo?: (line: string) => void;
  now?: () => Date;
}

const MAX_TEXT = 4_000;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** Local time with its offset, so a line can be matched with a server's log in another time zone. */
export function timestamp(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const zone = `${offset < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}${zone}`;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Matches the home folder however a path is written: `C:\Users\ada`, `C:/Users/ada`, or escaped in JSON. */
function homePattern(home: string | undefined): RegExp | null {
  const parts = (home ?? "").split(/[\\/]+/).filter(Boolean);
  if (parts.length === 0) return null;
  const root = home?.startsWith("/") ? "/" : "";
  return new RegExp(root + parts.map(escapeRegExp).join("[\\\\/]+") + "(?![\\w.-])", "gi");
}

export class LogFile {
  level: Level;
  private fd: number | null = null;
  private size = 0;
  private second = 0;
  private written = 0;
  private dropped = 0;
  private readonly home: RegExp | null;

  constructor(private readonly options: LogFileOptions) {
    this.level = options.level ?? "info";
    this.home = homePattern(options.home);
  }

  get directory(): string {
    return this.options.directory;
  }

  /** Writes one event. Takes anything, since the page calls it too, and never throws. */
  write(level: unknown, scope: unknown, text: unknown): void {
    if (!isLevel(level) || typeof scope !== "string" || typeof text !== "string" || ORDER[level] < ORDER[this.level]) return;
    const now = this.options.now?.() ?? new Date();
    if (!this.allow(now)) return;
    this.append(this.format(now, level, scope, text));
  }

  /** Everything still kept, oldest first. */
  read(): string {
    let all = "";
    for (let n = this.fileCount - 1; n >= 0; n--) {
      try {
        all += readFileSync(this.path(n), "utf8");
      } catch {
        // Not that many files yet.
      }
    }
    return all;
  }

  close(): void {
    if (this.fd !== null) closeSync(this.fd);
    this.fd = null;
  }

  private get fileCount(): number {
    return this.options.files ?? 5;
  }

  private path(n: number): string {
    return join(this.options.directory, n === 0 ? "pufferblow.log" : `pufferblow.${n}.log`);
  }

  private format(now: Date, level: Level, scope: string, text: string): string {
    let safe = redactText(text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text);
    if (this.home) safe = safe.replace(this.home, "~");
    // A message with line breaks is indented, so it cannot pass for another event.
    safe = safe.replace(/\r?\n|\r/g, "\n    ");
    const area = scope.replace(/[^\w:.-]/g, "").slice(0, 40);
    return `${timestamp(now)} ${level.toUpperCase().padEnd(5)} [${area}] ${safe}\n`;
  }

  private allow(now: Date): boolean {
    const second = Math.floor(now.getTime() / 1000);
    if (second !== this.second) {
      const dropped = this.dropped;
      this.second = second;
      this.written = 0;
      this.dropped = 0;
      if (dropped > 0) this.append(this.format(now, "warn", "log", `${dropped} more lines were left out: too many in one second`));
    }
    if (this.written >= (this.options.linesPerSecond ?? 300)) {
      this.dropped += 1;
      return false;
    }
    this.written += 1;
    return true;
  }

  private append(line: string): void {
    this.options.echo?.(line);
    try {
      const bytes = Buffer.byteLength(line);
      if (this.fd === null) this.open();
      if (this.size > 0 && this.size + bytes > (this.options.maxBytes ?? 5 * 1024 * 1024)) {
        this.rotate();
        this.open();
      }
      if (this.fd === null) return;
      // Written at once, not collected: the lines just before a crash are the ones that matter.
      writeSync(this.fd, line);
      this.size += bytes;
    } catch {
      // A full or read-only disk costs the log, never the app.
    }
  }

  private open(): void {
    mkdirSync(this.options.directory, { recursive: true });
    this.fd = openSync(this.path(0), "a", 0o600);
    this.size = fstatSync(this.fd).size;
  }

  private rotate(): void {
    this.close();
    rmSync(this.path(this.fileCount - 1), { force: true });
    for (let n = this.fileCount - 2; n >= 0; n--) if (existsSync(this.path(n))) renameSync(this.path(n), this.path(n + 1));
  }
}

let file: LogFile | null = null;

/** Where the main process's loggers write. Until this is called (and in tests) they do nothing. */
export function setLogFile(next: LogFile | null): void {
  file = next;
}

type Write = (message: string, ...data: unknown[]) => void;

/** A logger for one area of the main process, used like the page's `createLogger`. */
export function createMainLogger(scope: string): Record<Level, Write> {
  const at =
    (level: Level): Write =>
    (message, ...data) =>
      file?.write(level, scope, toLogText(message, data, level === "error"));
  return { debug: at("debug"), info: at("info"), warn: at("warn"), error: at("error") };
}
