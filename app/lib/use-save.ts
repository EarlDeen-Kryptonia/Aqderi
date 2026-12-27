import { useCallback, useState } from "react";
import { api } from "./api";

/** Shared busy and error state for a screen with several forms. */
export function useSave(reload: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const save = (path: string, setError: (message: string) => void) => async (data: FormData, form: HTMLFormElement) => {
    setBusy(true); setError(""); setSaved("");
    try { await api(path, Object.fromEntries(data)); form.reset(); setSaved("Saved."); await reload(); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return { busy, saved, save };
}
export function useError() {
  const [error, setError] = useState("");
  const fail = useCallback((e: Error) => setError(e.message), []);
  return { error, setError, fail };
}
