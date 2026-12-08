import { z } from "zod";
import { idSchema } from "./reference";
import { kinds, profiles, type Material, type MaterialKind } from "./model";
import { mindMapSchema } from "./knowledge-contract";

export const blockLabels = {
  summary: "Resumo rápido",
  explanation: "Explicação didática",
  concepts: "Conceitos",
  steps: "Passo a passo",
  example: "Exemplo prático",
  checklist: "Checklist de aplicação",
  application: "Próxima ação sugerida",
  insight: "Aprendizados",
  when: "Quando usar",
  objective: "Objetivo editorial",
  proof: "Tipo de prova",
  script: "Roteiro base",
  techniques: "Cenas e técnicas",
  mistakes: "Erros comuns",
  formula: "Fórmula do gancho",
  trigger: "Gatilho",
} as const;

const ids = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[\w.-]+$/);
export const sourceUrl = z
  .string()
  .max(3000)
  .refine(
    (value) => !value || (/^https:\/\//i.test(value) && URL.canParse(value)),
    "Use um link HTTPS.",
  );
const evidenceKinds = [
  "source",
  "interpretation",
  "illustrative",
  "real",
  "validated",
] as const;
export const evidenceLabels = {
  source: "Fonte",
  interpretation: "Interpretação",
  illustrative: "Exemplo ilustrativo",
  real: "Caso real",
  validated: "Aprendizado validado",
} as const;
const blockSchema = z.object({
  id: ids,
  kind: z.enum(
    Object.keys(blockLabels) as [
      keyof typeof blockLabels,
      ...(keyof typeof blockLabels)[],
    ],
  ),
  text: z.string().max(8000),
  evidence: z.enum(evidenceKinds).optional(),
  url: z.string().max(3000).optional(),
  checks: z
    .array(z.object({ id: ids, label: z.string().max(400) }))
    .max(30)
    .optional(),
});
export const studyContent = z
  .object({
    tags: z.array(z.string().trim().min(1).max(64)).max(30),
    blocks: z.array(blockSchema).max(24),
    map: mindMapSchema,
    nodeDetails: z
      .record(
        ids,
        z.object({ text: z.string().max(600), material: idSchema.optional() }),
      )
      .default({}),
  })
  .superRefine(({ blocks, map, nodeDetails }, ctx) => {
    const ids = new Set<string>();
    for (const [index, block] of blocks.entries()) {
      for (const id of [
        block.id,
        ...(block.checks ?? []).map((item) => item.id),
      ]) {
        if (ids.has(id))
          ctx.addIssue({
            code: "custom",
            path: ["blocks", index],
            message: "ID de bloco ou checklist repetido.",
          });
        ids.add(id);
      }
    }
    for (const id of Object.keys(nodeDetails)) {
      if (!map.nodes.some((node) => node.id === id))
        ctx.addIssue({
          code: "custom",
          path: ["nodeDetails", id],
          message: "Nó indisponível.",
        });
    }
  });
export const studyDraft = z.object({
  title: z.string().max(240),
  kind: z.enum(kinds),
  profile: z.union([z.enum(profiles), z.literal("")]),
  byline: z.string().max(240),
  topic: z.string().max(100),
  url: z.string().max(3000),
  related: z.array(idSchema).max(100),
  study: studyContent,
  project: z.string().uuid().optional(),
});
export type StudyContent = z.infer<typeof studyContent>;
export type StudyBlock = z.infer<typeof blockSchema>;
export type StudyDraft = z.infer<typeof studyDraft>;
export type MindMap = StudyContent["map"];
export type ReadingPosition =
  | { kind: "section"; value: string }
  | { kind: "pdf" | "video"; value: number };
export type ReadingState = {
  later: boolean;
  position: ReadingPosition | null;
  progress: number;
  completed: boolean;
  checks: Record<string, boolean>;
};
export type LibraryCollection = { id: string; title: string };
export type LibraryShelf = {
  collections: LibraryCollection[];
  drafts: { id: string; title: string; base: number }[];
  projects: LibraryCollection[];
  topics: { title: string }[];
};
export type DraftRecord = {
  id: string;
  base: number;
  revision: number;
  data: StudyDraft;
};
export function template(kind: MaterialKind): StudyBlock[] {
  const sectionKinds: StudyBlock["kind"][] =
    kind === "Formato"
      ? [
          "summary",
          "when",
          "objective",
          "proof",
          "steps",
          "script",
          "techniques",
          "example",
          "mistakes",
        ]
      : kind === "Gancho"
        ? ["summary", "formula", "objective", "trigger", "when", "example"]
        : [
            "summary",
            "explanation",
            "concepts",
            "steps",
            "example",
            "checklist",
            "application",
          ];
  return sectionKinds.map((kind) => ({ id: kind, kind, text: "" }));
}
export function contentFor(item: Material): StudyContent | undefined {
  if (item.study) return item.study;
  if (!item.knowledge) return;
  const knowledge = item.knowledge;
  const blocks: StudyBlock[] = [
    { id: "summary", kind: "summary", text: item.note },
    {
      id: "explanation",
      kind: "explanation",
      text: knowledge.didacticExplanation,
    },
    { id: "steps", kind: "steps", text: knowledge.steps.join("\n") },
    { id: "example", kind: "example", text: knowledge.examples.join("\n\n") },
    {
      id: "application",
      kind: "application",
      text: knowledge.practicalApplications.join("\n\n"),
    },
    { id: "insight", kind: "insight", text: knowledge.insights.join("\n\n") },
  ];
  return {
    blocks,
    tags: knowledge.tags,
    map: knowledge.mindMap,
    nodeDetails: {},
  };
}
export function draftFor(item: Material): StudyDraft {
  return {
    title: item.title,
    kind: item.kind,
    profile: item.profile as StudyDraft["profile"],
    byline: item.byline,
    topic: item.topic ?? "",
    url: item.url,
    related: item.related,
    study: contentFor(item) ?? {
      tags: item.tags ?? [],
      map: { nodes: [], edges: [] },
      nodeDetails: {},
      blocks: template(item.kind).map((block) =>
        block.kind === "summary" ? { ...block, text: item.note } : block,
      ),
    },
  };
}
export function filledBlocks(study: StudyContent) {
  return study.blocks.filter(
    (block) =>
      block.text.trim() || block.checks?.some((check) => check.label.trim()),
  );
}
