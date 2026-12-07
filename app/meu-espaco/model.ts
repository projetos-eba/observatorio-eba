import { z } from "zod";

export const captureKinds = ["Ideia", "Tarefa", "Nota", "Link", "Referência"] as const;
export const destinations = ["nota", "tarefa", "estudo", "pauta"] as const;
export type DestinationKind = typeof destinations[number];
export const uuid = z.string().uuid();
export const companyId = z.string().trim().min(1).max(180);
export const tagList = z.array(z.string().trim().min(1).max(32)).max(12);
export const attachmentIds = z.array(uuid).max(5).refine(ids => new Set(ids).size === ids.length);
export function isExternalLink(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

export const captureInput = z.object({
  id: uuid,
  body: z.string().trim().max(12000),
  kind: z.enum(captureKinds).nullable(),
  url: z.union([z.literal(""), z.string().trim().max(2048).refine(isExternalLink)]),
  company: companyId.nullable(),
  tags: tagList,
  attachmentIds,
}).strict().refine(input => !!(input.body || input.url || input.attachmentIds.length));

const text = z.string().max(12000);
const blockId = uuid;
const listItem = z.object({ id: uuid, text: z.string().max(1500) }).strict();
const block = z.discriminatedUnion("type", [
  z.object({id:blockId,type:z.literal("placeholder"),blockType:z.enum(["link","external","image"])}).strict(),
  z.object({ id: blockId, type: z.enum(["text", "heading", "quote"]), text }).strict(),
  z.object({ id: blockId, type: z.enum(["bullets", "numbered"]), items: z.array(listItem).max(40) }).strict(),
  z.object({ id: blockId, type: z.literal("checklist"), items: z.array(listItem.extend({ checked: z.boolean() })).max(40) }).strict(),
  z.object({ id: blockId, type: z.literal("link"), label: z.string().max(240), target: uuid }).strict(),
  z.object({ id: blockId, type: z.literal("external"), label: z.string().max(240), url: z.string().max(2048).refine(isExternalLink) }).strict(),
  z.object({ id: blockId, type: z.literal("image"), attachment: uuid, alt: z.string().trim().min(1).max(240) }).strict(),
]);

export const noteDocument = z.object({
  title: z.string().max(240),
  summary: z.string().max(1200),
  company: companyId.nullable(),
  tags: tagList,
  attachmentIds,
  sections: z.array(z.object({
    id: uuid,
    title: z.string().max(144),
    blocks: z.array(block).max(30),
  }).strict()).min(1).max(16),
}).strict();

export type NoteDocument = z.infer<typeof noteDocument>;
export type Block = z.infer<typeof block>;
export type CaptureInput = z.infer<typeof captureInput>;
export type Option = {id: string; name: string};
export type Attachment = {id: string; name: string; mime: string; size: number};
export type Destination = { kind: DestinationKind; target: string; scope: string; href: string };
export type Capture = Omit<CaptureInput, "attachmentIds"> & {
  title: string; created: string; archivedAt: string | null;
  attachments: Attachment[]; destination: Destination | null; destinationUnavailable?: boolean;
};
export type NoteCard = {
  id: string; title: string; excerpt: string; tags: string[]; updated: string; shared: boolean;
  canEdit: boolean; pinned: boolean; favorite: boolean;
};
export type Note = NoteCard & {
  revision: number; document: NoteDocument; capture: string | null;
  attachments: Attachment[]; readers: string[]; links: Record<string, string>;
};
export type SpaceOptions = {
  me: string; canTrash: boolean; companies: Option[]; brands: Option[]; tags: string[];
  recent: Pick<Capture, "id" | "title" | "kind" | "created">[];
};

export const spaceChange = "eba:space-change";
export const noteHref = (id: string) => "/anotacoes?" + new URLSearchParams({ id });
export const captureHref = (id: string) => "/caixa-de-entrada?" + new URLSearchParams({ id });
export const attachmentHref = (id: string) => "/api/meu-espaco/anexos?" + new URLSearchParams({ id });
export const noteTitle = (title: string) => title.trim() || "Anotação sem título";
export const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
export const uniqueTags = (tags: string[]) => [...new Map(tags.map(tag => [fold(tag), tag])).values()];

export const spaceDate = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "America/Sao_Paulo" });
export const templates = {
  "Em branco": [""],
  "Reunião": ["Pauta", "Decisões", "Próximos passos"],
  "Estudo": ["Resumo", "Conceitos", "Aplicação prática"],
  "Brainstorming": ["Desafio", "Ideias-chave", "Hipóteses"],
  "Planejamento": ["Resumo", "Ideias-chave", "Próximos passos", "Checklist"],
} as const;
export function newDocument(template: keyof typeof templates): NoteDocument {
  return {
    title: "", summary: "", company: null, tags: [], attachmentIds: [],
    sections: templates[template].map(title => ({
      id: crypto.randomUUID(), title,
      blocks: [title === "Checklist"
        ? { id: crypto.randomUUID(), type: "checklist", items: [{ id: crypto.randomUUID(), text: "", checked: false }] }
        : { id: crypto.randomUUID(), type: "text", text: "" }],
    })),
  };
}
