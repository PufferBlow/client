/*
 * The CommonJS half of the "one React" rule (see `server.deps.inline` in vite.config.ts for the other). Libraries
 * installed beside @pufferblow/spines that are CommonJS `require` React themselves, past Vite, and would find the
 * copy next to them. Point those requires at this project's copy.
 */
import Module from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const modules = join(dirname(fileURLToPath(import.meta.url)), "../../node_modules");
const resolver = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string };
const original = resolver._resolveFilename;

resolver._resolveFilename = function (request, ...rest) {
  return original.call(this, /^react(-dom)?(\/|$)/.test(request) ? join(modules, request) : request, ...rest);
};
