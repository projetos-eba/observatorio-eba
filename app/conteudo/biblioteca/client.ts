"use client";
import { useEffect, useState } from "react";
import { api, json, partSize, type Material, type CatalogItem } from "./model";
import type { RelatedVideo } from "./video-source";
export type List = { items: CatalogItem[]; next: boolean; total: number };
export type Detail = {
  capture?: string;
  canReview?: boolean;
  canEditKnowledge?: boolean;
  archived?: boolean;
  canTrash?: boolean;
  item: Material;
  related: CatalogItem[];
  relatedVideo?: RelatedVideo;
  uses: { id: string; version: number; title: string }[];
};
export function path(
  brand: string,
  params: Record<string, string> = {},
  sub = "",
) {
  return api + sub + "?" + new URLSearchParams({ marca: brand, ...params });
}
export function useData<T>(
  url: string,
  refresh = 0,
  pending?: (data: T) => boolean,
) {
  const [state, set] = useState<{ key: string; data?: T; error?: string }>();
  const key = url + "|" + refresh;
  useEffect(() => {
    if (!url) return;
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const data = await json<T>(url, undefined, ac.signal);
        if (ac.signal.aborted) return;
        set({ key, data });
        if (pending?.(data)) timer = setTimeout(load, 5000);
      } catch (e) {
        if (!ac.signal.aborted) set({ key, error: (e as Error).message });
      }
    }
    void load();
    return () => {
      ac.abort();
      clearTimeout(timer);
    };
  }, [url, key, pending]);
  return state?.key === key ? state : { key };
}
export async function uploadFile(
  brand: string,
  file: File,
  progress: (p: number) => void,
) {
  const mime = file.name.toLowerCase().endsWith(".pdf")
    ? "application/pdf"
    : file.name.toLowerCase().endsWith(".mov")
      ? "video/quicktime"
      : "video/mp4";
  if (file.size > (mime === "application/pdf" ? 50 : 512) * 1024 * 1024)
    throw Error("Arquivo acima do limite.");
  const hashes = [];
  for (let pos = 0; pos < file.size; pos += partSize) {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      await file.slice(pos, pos + partSize).arrayBuffer(),
    );
    hashes.push(
      Array.from(new Uint8Array(digest), (v) =>
        v.toString(16).padStart(2, "0"),
      ).join(""),
    );
  }
  const key = "eba-upload:" + brand + ":" + file.name + ":" + hashes.join(".");
  const id = localStorage.getItem(key) || crypto.randomUUID();
  localStorage.setItem(key, id);
  const url = path(brand, {}, "/envio");
  const status = await json<{ ready: boolean; parts: number[] }>(url, {
    action: "start",
    id,
    name: file.name,
    size: file.size,
    mime,
  });
  if (!status.ready) {
    for (let pos = 0, part = 1; pos < file.size; pos += partSize, part++) {
      if (!status.parts.includes(part)) {
        const r = await fetch(
          url + "&id=" + encodeURIComponent(id) + "&parte=" + part,
          { method: "PUT", body: file.slice(pos, pos + partSize) },
        );
        if (!r.ok)
          throw Error(
            ((await r.json()) as { error?: string }).error ||
              "Envio interrompido. Selecione o mesmo arquivo para retomar.",
          );
      }
      progress(Math.min(100, Math.round(((pos + partSize) * 100) / file.size)));
    }
    await json(url, { action: "complete", id });
  }
  return id;
}
