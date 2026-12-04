"use client";
import { useMemo, useSyncExternalStore } from "react";
import type { HubData } from "../model";
import type { Selection, Summary } from "./model";

const changed = "eba-library-draft";
const empty = "[]";

function read(key: string) {
  try {
    return localStorage.getItem(key) || empty;
  } catch {
    return empty;
  }
}

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(changed, notify);
  };
}

export function useSavedMaterials({
  brand,
  me,
}: Pick<HubData, "brand" | "me">) {
  const key = "eba-pauta:" + JSON.stringify([me, brand.id]);
  const stored = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => empty,
  );
  const refs = useMemo(() => {
    try {
      const decoded = JSON.parse(stored);
      return Array.isArray(decoded) ? (decoded as Selection) : [];
    } catch {
      return [];
    }
  }, [stored]);
  function toggle({ id, version, title, kind, profile }: Summary) {
    const next = refs.some((r) => r.id === id)
      ? refs.filter((r) => r.id !== id)
      : [...refs, { id, version, title, kind, profile }].slice(0, 5);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event(changed));
    } catch {
      return false;
    }
    return true;
  }
  return { refs, toggle };
}
