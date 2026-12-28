import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

/** Loads a GET route, and again whenever reload() is called or the path changes. */
export function useData<T>(path: string, onError: (e: Error) => void) {
  const [data, setData] = useState<T>();
  const reload = useCallback(() => api(path).then(setData).catch(onError), [path, onError]);
  useEffect(() => { void reload(); }, [reload]);
  return [data, reload] as const;
}
