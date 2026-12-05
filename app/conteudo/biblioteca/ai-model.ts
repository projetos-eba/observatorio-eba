import { z } from "zod";
import { refSchema } from "./reference";
export const providers = ["openai", "claude"] as const;
export const models = {
  openai: "gpt-5.4-mini",
  claude: "claude-haiku-4-5-20251001",
} as const;
export const jobInput = z
  .object({
    provider: z.enum(providers),
    operation: z.enum(["analisar", "combinar"]),
    refs: z.array(refSchema).min(1).max(5),
    question: z.string().trim().max(1000),
    start: z.number().int().min(0).max(3599).default(0),
    end: z.number().int().min(1).max(3600).default(60),
    firstPage: z.number().int().min(1).max(200).default(1),
    lastPage: z.number().int().min(1).max(200).default(5),
  })
  .refine(
    (x) =>
      x.end > x.start &&
      x.end - x.start <= 600 &&
      x.lastPage >= x.firstPage &&
      x.lastPage - x.firstPage < 20 &&
      (x.operation === "combinar" || x.refs.length === 1) &&
      new Set(x.refs.map((r) => r.id)).size === x.refs.length,
    "Revise o intervalo, as páginas ou a seleção.",
  );
export type JobInput = z.infer<typeof jobInput>;
export const reserveCents = (i: JobInput, video: boolean) =>
  (i.provider === "claude" ? 14 : 12) +
  (video && i.operation === "analisar" && i.provider === "openai"
    ? Math.ceil((i.end - i.start) / 60) * 1
    : 0);
export const short = z.string().min(1).max(2500);
export const answerSchema = z.object({
  summary: short,
  limits: z.string().max(2000),
  observations: z.array(z.object({ text: short, citation: short })).max(20),
  proposals: z
    .array(
      z.object({
        title: short,
        angle: short,
        audience: short,
        hook: short,
        format: short,
        demonstration: short,
        cta: short,
        metric: short,
        reason: short,
        citations: z.array(short).min(1).max(12),
      }),
    )
    .max(3),
});
const str = { type: "string" };
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const array = (items: unknown) => ({ type: "array", items });
export const wireSchema = object({
  summary: str,
  limits: str,
  observations: array(object({ text: str, citation: str })),
  proposals: array(
    object({
      title: str,
      angle: str,
      audience: str,
      hook: str,
      format: str,
      demonstration: str,
      cta: str,
      metric: str,
      reason: str,
      citations: array(str),
    }),
  ),
});
export type JobRow = {
  id: string;
  brand: string;
  provider: "openai" | "claude";
  member: string;
  input: string;
  reserved: number;
  state: string;
  output: string;
  charged: number;
  updated: string;
};
export const spentSql =
  "COALESCE(SUM(CASE WHEN state IN ('queued','preparing','running','review') THEN reserved ELSE charged END),0)";
