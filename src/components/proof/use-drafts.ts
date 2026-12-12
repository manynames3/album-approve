import { useState, useSyncExternalStore } from "react";
import type { SpreadPin } from "./spread-canvas";

type Draft = { body: string; pin?: SpreadPin | null; parentId?: string };
type Drafts = Record<string, Draft>;
function subscribe(fn: () => void) {
  window.addEventListener("proof-drafts", fn);
  return () => window.removeEventListener("proof-drafts", fn);
}
export function useDrafts(scope: string) {
  const [fallback, setFallback] = useState<string>();
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return fallback ?? sessionStorage.getItem(scope);
      } catch {
        return fallback ?? null;
      }
    },
    () => null,
  );
  const drafts: Drafts = {};
  try {
    const parsed = JSON.parse(raw || "{}");
    for (const [id, d] of Object.entries(parsed as Drafts))
      if (typeof d?.body === "string") drafts[id] = d;
  } catch {}
  function save(id: string, draft?: Draft) {
    const next = { ...drafts };
    if (draft) next[id] = draft;
    else delete next[id];
    const value = JSON.stringify(next);
    try {
      sessionStorage.setItem(scope, value);
      setFallback(undefined);
      window.dispatchEvent(new Event("proof-drafts"));
    } catch {
      setFallback(value);
    }
  }
  return { drafts, save, volatile: fallback !== undefined };
}
