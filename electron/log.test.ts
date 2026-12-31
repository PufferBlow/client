import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMainLogger, LogFile, setLogFile, timestamp } from "./log";

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "pb-log-"));
});
afterEach(() => {
  setLogFile(null);
  rmSync(directory, { recursive: true, force: true });
});

const current = () => readFileSync(join(directory, "pufferblow.log"), "utf8");

describe("the log file", () => {
  it("writes the time, level, area and message, and leaves out what is below its level", () => {
    const log = new LogFile({ directory });
    log.write("info", "app", "started");
    log.write("debug", "net", "quiet");
    log.level = "debug";
    log.write("debug", "net", "loud");
    log.close();
    const lines = current().trimEnd().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d INFO {2}\[app\] started$/);
    expect(lines[1]).toMatch(/DEBUG \[net\] loud$/);
  });

  it("starts a new file when one is full, and keeps only so many", () => {
    const log = new LogFile({ directory, maxBytes: 200, files: 3 });
    for (let n = 0; n < 30; n++) log.write("info", "app", `line ${n}`);
    log.close();
    expect(readdirSync(directory).sort()).toEqual(["pufferblow.1.log", "pufferblow.2.log", "pufferblow.log"]);
    for (const name of readdirSync(directory)) expect(statSync(join(directory, name)).size).toBeLessThanOrEqual(200);
    const kept = [...log.read().matchAll(/line (\d+)/g)].map((m) => Number(m[1]));
    expect(kept.at(-1)).toBe(29);
    expect(kept).toEqual([...kept].sort((a, b) => a - b));
  });

  it("carries on in the same file after a restart", () => {
    const first = new LogFile({ directory });
    first.write("info", "app", "one");
    first.close();
    const second = new LogFile({ directory });
    second.write("info", "app", "two");
    second.close();
    expect(second.read()).toMatch(/one\n.*two\n$/);
  });

  it("keeps out tokens and the home folder, and does not let a message pass for another line", () => {
    const log = new LogFile({ directory, home: "C:\\Users\\ada" });
    log.write("error", "page", "at file:///C:/Users/ada/app.js\nand C:\\Users\\ada\\x and C:\\Users\\adam token=SECRET\n2030-01-01 INFO  [app] forged");
    log.close();
    expect(current()).toContain("file:///~/app.js");
    expect(current()).toContain("~\\x and C:\\Users\\adam");
    expect(current()).not.toContain("SECRET");
    expect(current().split("\n")[2]).toMatch(/^ {4}2030/);
  });

  it("ignores anything from the page that is not an event", () => {
    const log = new LogFile({ directory });
    log.write("toString", "app", "x");
    log.write("info", 4, "x");
    log.write("info", "app", { big: true });
    expect(readdirSync(directory)).toEqual([]);
  });

  it("drops the rest of a flood and says how much it left out", () => {
    let now = new Date(2030, 0, 1, 12, 0, 0);
    const log = new LogFile({ directory, linesPerSecond: 2, now: () => now });
    for (let n = 0; n < 5; n++) log.write("info", "app", `line ${n}`);
    now = new Date(2030, 0, 1, 12, 0, 1);
    log.write("info", "app", "later");
    log.close();
    expect(current()).toContain("3 more lines were left out");
    expect(current().trimEnd().split("\n")).toHaveLength(4);
  });

  it("does not fail when nothing can be written", () => {
    writeFileSync(join(directory, "taken"), "");
    const log = new LogFile({ directory: join(directory, "taken") });
    expect(() => log.write("error", "app", "x")).not.toThrow();
  });

  it("writes the offset of the local time", () => {
    expect(new Date(timestamp(new Date(1_900_000_000_123))).getTime()).toBe(1_900_000_000_123);
  });
});

describe("the main process's loggers", () => {
  it("do nothing until there is a file, then write data and where an error came from", () => {
    const log = createMainLogger("vault");
    log.info("lost");
    const file = new LogFile({ directory });
    setLogFile(file);
    log.warn("refused", { status: 401, refresh_token: "SECRET" });
    log.error("broke", new Error("why"));
    file.close();
    expect(current()).toContain('[vault] refused {"status":401,"refresh_token":"***"}');
    expect(current()).toMatch(/broke \| Error: why\n {4}at /);
    expect(current()).not.toContain("lost");
  });
});
