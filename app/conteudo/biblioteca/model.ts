import type { Pointer } from "../model";
import type { Knowledge, KnowledgeStatus } from "./knowledge-contract";

import type { StudyContent } from "./study";

export const kinds = [
  "Vídeo",
  "PDF",
  "Artigo",
  "Link social",
  "Gancho",
  "Dor",
  "Pauta",
  "Formato",
  "Experimento",
  "Estudo",
  "Tema",
  "Roteiro",
  "Ativo",
] as const;
export const profiles = ["Antonio", "EBA Web", "Antonio e EBA Web"] as const;
export const studyTopics = [
  "Roteiros",
  "Linha editorial",
  "Ganchos",
  "Produção",
  "Entrega na câmera",
  "Teste e retenção",
] as const;
export type MaterialKind = (typeof kinds)[number];
export type Segment = {
  text: string;
  second?: number;
  page?: number;
  anchor?: string;
};
export type Media = { key: string; mime: string; size: number; name: string };
export type Scene = {
  title: string;
  seconds: number | null;
  speech: string;
  image: string;
  imageA: string;
  imageB: string;
  overlay: string;
  audio: string;
  assets: string;
};
export type Script = {
  fields: Record<string, string>;
  scenes: Scene[];
  experiment: Record<string, string>;
};
export type MaterialData = {
  note: string;
  url: string;
  byline: string;
  topic?: string;
  tags?: string[];
  study?: StudyContent;
  segments: Segment[];
  related: string[];
  legacyStatus?: "planejada" | "producao" | "publicada";
  media?: Media;
  cover?: Media;
  asset?: Pointer;
  script?: Script;
  sourceHash?: string;
  knowledge?: Knowledge;
};
export type Summary = Pointer & {
  title: string;
  kind: MaterialKind;
  profile: string;
};
export type Material = Summary & MaterialData;
export type Selection = Summary[];
export type CatalogItem = Summary & {
  excerpt: string;
  topic?: string | null;
  tags?: string[];
  position?: import("./study").ReadingPosition;
  readingVersion?: number;
  preview: "cover" | "image" | "";
  reviewStatus?: KnowledgeStatus | null;
};
export type Proposal = {
  title: string;
  angle: string;
  audience: string;
  hook: string;
  format: string;
  demonstration: string;
  cta: string;
  metric: string;
  reason: string;
  citations: string[];
};
export type Observation = { text: string; citation: string };
export type Analysis = {
  summary: string;
  observations: Observation[];
  proposals: Proposal[];
  limits: string;
  evidence: Record<
    string,
    {
      id: string;
      version: number;
      text: string;
      second?: number;
      page?: number;
    }
  >;
};
export type ProposalOrigin = { job: string; index: number };
export type EditorialSeed = {
  refs: Selection;
  proposal?: Proposal;
  origin?: ProposalOrigin;
};
export const api = "/api/conteudo/biblioteca";
export const partSize = 8 * 1024 * 1024;
export const mediaMax = (mime: string) =>
  (mime === "application/pdf" ? 50 : 512) * 1024 * 1024;
export const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function libraryUrl(brand: string, id?: string, version?: number) {
  return (
    "/conteudo?" +
    new URLSearchParams({
      marca: brand,
      vista: "biblioteca",
      ...(id ? { id } : {}),
      ...(version ? { versao: String(version) } : {}),
    })
  );
}
export function mediaUrl(brand: string, m: Pointer, cover = false) {
  return (
    api +
    "/midia?" +
    new URLSearchParams({
      marca: brand,
      id: m.id,
      versao: String(m.version),
      ...(cover ? { capa: "1" } : {}),
    })
  );
}
export function timeLabel(n: number) {
  return Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
}
export async function json<T>(
  url: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch(url, {
    signal,
    cache: "no-store",
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const value = await r.json();
  if (!r.ok)
    throw Error(
      (value as { error?: string }).error || "Não foi possível concluir.",
    );
  return value as T;
}
