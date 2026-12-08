import { z } from "zod";
import { idSchema } from "./reference";

export const knowledgeApi = "/api/knowledge";
export const knowledgeDoc = knowledgeApi + "/openapi.json";
export const museSettings = "/api/integracoes/muse";
export const museBrand = "eba";

export const limits = {
  body: 128 * 1024,
  title: 240,
  category: 120,
  source: 3000,
  summary: 1200,
  explanation: 16000,
  entries: 30,
  entry: 2000,
  tags: 30,
  tag: 64,
  related: 30,
  nodes: 60,
  nodeId: 64,
  nodeLabel: 240,
  edges: 120,
  edgeLabel: 160,
  query: 120,
  page: 1000,
  pageSize: 30,
  defaultPageSize: 20,
} as const;

const text = (limit: number) => z.string().trim().min(1).max(limit);
const details = z.array(text(limits.entry)).max(limits.entries).default([]);
const nodeId = z.string().min(1).max(limits.nodeId).regex(/^[\w.-]+$/);
export const mindMapSchema = z.object({
  nodes: z.array(z.object({ id: nodeId, label: text(limits.nodeLabel) }).strict()).max(limits.nodes),
  edges: z.array(z.object({ from: nodeId, to: nodeId, label: text(limits.edgeLabel).optional() }).strict()).max(limits.edges),
}).strict().superRefine(({ nodes, edges }, context) => {
  const ids = new Set<string>();
  const connections = new Set<string>();
  nodes.forEach(({ id }, index) => {
    if (ids.has(id)) context.addIssue({ code: "custom", path: ["nodes", index, "id"], message: "ID de nó repetido." });
    ids.add(id);
  });
  edges.forEach(({ from, to, label }, index) => {
    const connection = JSON.stringify([from, to, label || ""]);
    if (!ids.has(from) || !ids.has(to)) {
      context.addIssue({ code: "custom", path: ["edges", index], message: "A conexão deve apontar para dois IDs de nós do mapa." });
    } else if (connections.has(connection)) {
      context.addIssue({ code: "custom", path: ["edges", index], message: "Conexão repetida." });
    }
    connections.add(connection);
  });
});

export const knowledgeInput = z.object({
  title: text(limits.title),
  category: text(limits.category),
  originalSource: text(limits.source).url().regex(/^https:\/\//i, "Use uma URL HTTPS."),
  quickSummary: text(limits.summary),
  didacticExplanation: text(limits.explanation),
  mindMap: mindMapSchema.default({ nodes: [], edges: [] }),
  steps: details,
  examples: details,
  practicalApplications: details,
  insights: details,
  tags: z.array(text(limits.tag)).max(limits.tags).default([]),
  relatedMaterials: z.array(idSchema).max(limits.related).default([]),
}).strict();

export type KnowledgeStatus = "pending_review" | "approved";
export const reviewLabels = {
  pending_review: "Pendente de revisão",
  approved: "Aprovado",
} satisfies Record<KnowledgeStatus, string>;
export type Knowledge = Pick<z.infer<typeof knowledgeInput>,
  "category" | "didacticExplanation" | "mindMap" | "steps" | "examples" | "practicalApplications" | "insights" | "tags"
> & { status: KnowledgeStatus; reviewedBy?: string; reviewedAt?: string };

const integer = (max: number, fallback: number) => z.string().regex(/^[1-9]\d*$/)
  .transform(Number).pipe(z.number().int().max(max)).default(String(fallback));

export const knowledgeQuery = z.object({
  q: z.string().trim().max(limits.query).default(""),
  category: text(limits.category).optional(),
  id: idSchema.optional(),
  page: integer(limits.page, 1),
  limit: integer(limits.pageSize, limits.defaultPageSize),
}).strict();

export type MuseSettings = {
  key: { id: string; created: string } | null;
  imports: { id: string; title: string; imported: string; status: KnowledgeStatus }[];
  next: boolean;
};
