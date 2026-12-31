import { ROWS_PER_PAGE } from "../../lib/paging";
import { authed } from "../../services/authed";
import type { FilePage, FileQuery, StorageOverview } from "./types";

const STORAGE = "/api/v1/storage";

export async function getStorageOverview(): Promise<StorageOverview> {
  const { storage } = await authed.query<{ storage: StorageOverview }>("GET", `${STORAGE}/overview`);
  if (!storage) throw new Error("The server returned an unexpected response.");
  return storage;
}

export function listStoredFiles({ q, kind, state, uploader, sort, page }: FileQuery): Promise<FilePage> {
  return authed.query<FilePage>("GET", `${STORAGE}/library`, {
    query: { sort, page, per_page: ROWS_PER_PAGE, ...(q ? { q } : {}), ...(kind ? { kind } : {}), ...(state ? { state } : {}), ...(uploader ? { uploader } : {}) },
  });
}

/** `kept` are the ones the server would not delete: they are in use as a picture, or were just sent again. */
export const deleteStoredFiles = (ids: string[]) => authed.body<{ deleted: string[]; kept: string[]; freed_bytes: number }>("POST", `${STORAGE}/library/delete`, { ids });

export const clearUnusedFiles = (includeLoose: boolean) =>
  authed.body<{ deleted_count: number; freed_bytes: number }>("POST", `${STORAGE}/library/clear-unused`, { include_loose: includeLoose });

export const setStorageLimit = (gigabytes: number) => authed.body<{ limit_bytes: number }>("PUT", `${STORAGE}/limit`, { limit_gb: gigabytes });
