import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminKeys } from "../admin/hooks";
import { healthKeys } from "../health/hooks";
import * as api from "./api";
import type { FileQuery } from "./types";

export const storageKeys = { all: ["storage"] as const, overview: ["storage", "overview"] as const, files: ["storage", "files"] as const };

export const useStorageOverview = () => useQuery({ queryKey: storageKeys.overview, queryFn: api.getStorageOverview, staleTime: 15_000, retry: false });

/** One page of files. The page before stays up while the next one loads. */
export const useStoredFiles = (query: FileQuery) =>
  useQuery({ queryKey: [...storageKeys.files, query], queryFn: () => api.listStoredFiles(query), placeholderData: keepPreviousData, staleTime: 15_000, retry: false });

export function useStorageAdmin() {
  const client = useQueryClient();
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: storageKeys.all }),
      client.invalidateQueries({ queryKey: adminKeys.audit }),
      client.invalidateQueries({ queryKey: healthKeys.details }),
    ]);
  return {
    remove: useMutation({ mutationFn: api.deleteStoredFiles, onSuccess: refresh }),
    clear: useMutation({ mutationFn: api.clearUnusedFiles, onSuccess: refresh }),
    setLimit: useMutation({ mutationFn: api.setStorageLimit, onSuccess: refresh }),
  };
}
