import type { RecordRef } from "../workspace/records";

export type Pointer = { id: string; version: number };
export type Origin =
  | { kind: "signal" | "experiment"; id: string; version: number }
  | { kind:"minute"; id:string; scope:string; version:number }
  | (RecordRef & { kind: "note" | "material" | "decision"; version: number });
export type OriginLink = { title: string; href: string };
export type RadarSignal = {
  id: string; revision: number; title: string; summary: string; source: string; sourceDate: string;
  url: string; theme: string; example?: boolean; score?: number; reason?: string;
  status?: string; impact?: string; why?: string; changed?: string; opportunity?: string; risks?: string; next?: string;
};
export const destinations = ["Proposta", "Diagnóstico", "Página", "Comunicação", "Aprendizado"] as const;
export type RadarInsight = { id: string; title: string; text: string; date: string; destination: string;
  recordId?: string; author?: string; origin?: Origin; sourceLink?: OriginLink; example?: boolean; };
export type RadarFeed = { items: RadarSignal[]; sources: string[]; themes: string[]; next: boolean; };
export type RadarDetail = { item: RadarSignal; materials: OriginLink[]; insights: OriginLink[]; tests: OriginLink[]; };
export type MaterialOrigin = { origin?: OriginLink; experiments: OriginLink[]; };

export const signalHref = (id: string) => "/radar?" + new URLSearchParams({ novidade: id });
export const experimentHref = (id: string) => "/experimentos#experimento-" + encodeURIComponent(id);
export const insightHref = (id: string) => "/radar?" + new URLSearchParams({ vista: "insights", insight: id });
export const materialHref = (id: string, version?:number) => "/conteudo?" + new URLSearchParams({
  marca: "eba", vista: "biblioteca", id, ...(version ? {versao:String(version)} : {}),
});
export const pointerKey = (value:Pointer) => value.id + ":" + value.version;
export const newExperimentHref = (params: Record<string,string> = {}) =>
  "/experimentos?" + new URLSearchParams({ novo: "1", ...params });

export function externalHref(url?: string) {
  try {
    const parsed = new URL(url || "");
    if (["https:", "http:"].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed.href;
  } catch {}
  return "";
}
