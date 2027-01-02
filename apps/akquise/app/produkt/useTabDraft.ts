"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * Entwurf im Speicher dieses Browser-Tabs. Übersteht das Neuladen, verlässt den
 * Browser nie. Ohne verfügbaren Speicher arbeitet die Seite im Arbeitsspeicher.
 */
const memory = new Map<string, string>();
const event = "studioone-tab-draft";
function read(key: string) {
  try {
    return window.sessionStorage.getItem(key) ?? memory.get(key) ?? "";
  } catch {
    return memory.get(key) ?? "";
  }
}
function write(key: string, value: string) {
  memory.set(key, value);
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Speicher gesperrt oder voll: Der Entwurf gilt bis zum Neuladen.
  }
  window.dispatchEvent(new Event(event));
}
function subscribe(listener: () => void) {
  window.addEventListener(event, listener);
  return () => window.removeEventListener(event, listener);
}

export function useTabDraft<T extends object>(key: string, initial: T) {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => "",
  );
  const value = useMemo<T>(() => {
    try {
      return raw ? { ...initial, ...JSON.parse(raw) } : initial;
    } catch {
      return initial;
    }
  }, [raw, initial]);
  const update = useCallback(
    (patch: Partial<T>) => write(key, JSON.stringify({ ...value, ...patch })),
    [key, value],
  );
  const reset = useCallback(() => write(key, ""), [key]);
  return [value, update, reset] as const;
}
