import { offsetDay, type Channel, type Edition, type Format, type Publication } from "./model";

export const editorialObjectives = ["Autoridade", "Conexão", "Alcance", "Conversão"] as const;
export const editorialPriorities = ["Baixa", "Média", "Alta"] as const;
export const qualityChecks = ["Gancho claro", "Legenda conferida", "CTA adequado", "Diretrizes de marca conferidas"] as const;
export const productionTemplates = ["Em branco", "Roteiro de vídeo", "Carrossel didático", "Artigo"] as const;

const compatibleFormats: Record<Channel, readonly Format[]> = {
  Instagram: ["Reel", "Carrossel", "Stories", "Post", "Vídeo", "Anúncio", "Roteiro"],
  Facebook: ["Reel", "Carrossel", "Stories", "Post", "Vídeo", "Anúncio", "Roteiro"],
  LinkedIn: ["Carrossel", "Post", "Vídeo", "Artigo", "Anúncio", "Roteiro"],
  YouTube: ["Vídeo curto", "Vídeo", "Anúncio", "Roteiro"],
  Site: ["Artigo", "Post", "Vídeo", "Roteiro"],
  WhatsApp: ["Post", "Vídeo", "Stories", "Roteiro"],
  "E-mail": ["E-mail", "Roteiro"],
};

export const editorialFormats = (channel: Channel, previous?: Format) => {
  const options = compatibleFormats[channel];
  return previous && !options.includes(previous) ? [...options, previous] : options;
};
export const timedFormat = (format: string) => ["Reel", "Stories", "Vídeo", "Vídeo curto"].includes(format);
export type EditorialBlock = { id: string; title: string; text: string };
export type Production = {
  objective: (typeof editorialObjectives)[number] | "";
  priority: (typeof editorialPriorities)[number];
  seconds: number | null;
  template: (typeof productionTemplates)[number];
  caption: string;
  blocks: EditorialBlock[];
  checklist: string[];
  quality: string[];
};
export const emptyProduction: Production = {
  objective: "", priority: "Média", seconds: null, template: "Em branco", caption: "", blocks: [], checklist: [], quality: [],
};
export type DraftFields = Pick<Edition, "title" | "brief" | "goal" | "stage" | "due" | "owner" | "decision" | "radar" | "plan" | "assets" | "proposalOrigin"> & {
  channel: Channel;
  format: Format | "";
  production: Production;
  library: NonNullable<Edition["library"]>;
  reuse: string;
  measurement: string;
};
export type EditorialDraft = { id: string; author: string; version: number; at: string; base: number; step: number; fields: DraftFields };
export type Measurement = {
  id: string;
  version: number;
  author: string;
  at: string;
  publication: string;
  indicator: (typeof indicators)[number];
  value: number;
  start: string;
  end: string;
  source: string;
};
export const indicators = ["Alcance", "Impressões", "Visualizações", "Interações", "Salvamentos", "Cliques"] as const;
export const comparisonDays = 30;
export const comparisonEnd = (publication: Publication) => offsetDay(publication.published, comparisonDays - 1);
export const comparableMeasurement = (item: Measurement, publication: Publication) =>
  !!publication.published && item.start === publication.published && item.end === comparisonEnd(publication);
