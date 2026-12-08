import { z } from "zod";
import { businessDay, normalize, stages, type DealStage } from "./model";

const text = (max: number) => z.string().trim().max(max);
export const crmId = z.string().uuid();
export const crmDay = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
});
export const httpsUrl = z.union([z.literal(""), z.string().max(2048).url().refine((value) => value.startsWith("https://"))]);
const canvaUrl = httpsUrl.refine((value) => !value || /(^|\.)canva\.com$/.test(new URL(value).hostname));
const items = z.array(z.object({ id: crmId, label: text(240), checked: z.boolean(), customized: z.boolean() }).strict()).max(32)
  .refine((list) => new Set(list.map((item) => item.id)).size === list.length);
const proposalEdition = z.object({ version: z.number().int().nonnegative(), items, model: httpsUrl.optional(), preview: httpsUrl.optional() }).strict();

export const detailsSchema = z.object({
  title: text(160), estimate: z.string().max(16), closing: z.union([z.literal(""), crmDay]),
  priority: z.enum(["Baixa", "Média", "Alta"]), needs: z.array(text(64)).max(12),
  objective: text(120), scenario: text(2500), outcome: text(2500), extra: text(2500),
  deliveries: z.record(text(120), proposalEdition).refine((entries) => Object.keys(entries).length <= 24),
  payment: text(800), recurrence: text(80), deliveryTime: text(100), summary: text(500),
  notes: text(2500), checklist: items, reactivation: z.string().min(3).max(278).optional(),
  pdf: crmId.or(z.literal("")), pdfName: text(240), pdfScope: text(120),
}).strict();

export type CommercialDetails = z.infer<typeof detailsSchema>;
export type CommercialItem = z.infer<typeof items>[number];

export const defaultChecklist = ["Enviar proposta comercial", "Ajustar escopo e valores", "Agendar retorno", "Confirmar início"];
export const defaultNeeds = ["Aumento de demanda", "Fortalecimento da marca", "Produção de conteúdo", "Presença digital", "Performance", "Lançamento"];
export const objectives = ["Gerar demanda", "Fortalecer marca", "Organizar comunicação"];

export const blankDetails = (): CommercialDetails => ({
  title: "", estimate: "", closing: "", priority: "Média", needs: [],
  objective: "", scenario: "", outcome: "", extra: "", deliveries: {},
  payment: "", recurrence: "", deliveryTime: "", summary: "", notes: "",
  checklist: defaultChecklist.map((label) => ({ id: crypto.randomUUID(), label, checked: false, customized: false })),
  pdf: "", pdfName: "", pdfScope: "",
});
export const fieldSchema = z.object({
  company: text(240), name: text(240), contact: text(240), email: text(254), phone: text(240),
  source: text(240), service: text(120), owner: text(240), stage: z.enum(stages), proof: text(800), channel: text(800).default(""),
  next: text(2500), due: z.union([z.literal(""), crmDay]), proposalUrl: text(2048),
  monthly: z.string().max(16), once: z.string().max(16), goal: text(2500),
}).strict();
export const draftSchema = z.object({ step: z.number().int().min(0).max(3), fields: fieldSchema, details: detailsSchema }).strict();
export type CommercialDraft = z.output<typeof draftSchema>;
export type DraftListItem = { id: string; title: string; step: number; updated: string };

export const templateSchema = z.object({
  scope: text(120).min(1), version: z.number().int().nonnegative(),
  labels: z.array(text(240).min(1)).max(24), model: canvaUrl, preview: httpsUrl,
}).strict();
export type CommercialTemplate = z.infer<typeof templateSchema>;
export const starterTemplates: CommercialTemplate[] = [
  ["Conteúdo", ["Planejamento editorial", "Produção de conteúdo", "Gestão e agendamento", "Relatório de desempenho"]],
  ["Performance", ["Diagnóstico de campanhas", "Plano de mídia", "Otimização e acompanhamento", "Relatório de desempenho"]],
  ["Estratégia", ["Diagnóstico estratégico", "Prioridades e plano de ação", "Apresentação das recomendações"]],
  ["Estrutura digital", ["Diagnóstico da presença digital", "Estrutura de canais e pontos de contato", "Plano de implantação"]],
  ["Projeto completo", ["Diagnóstico inicial", "Planejamento da execução", "Produção e implantação", "Acompanhamento de resultados"]],
].map(([scope, labels]) => ({ scope: scope as string, labels: labels as string[], version: 0, model: "", preview: "" }));

const optionalDeliverables = new Map([
  ["conteudo", ["Guia de tom de voz", "Roteiros para vídeos curtos", "Biblioteca de pautas"]],
  ["performance", ["Plano de testes A/B", "Painel de indicadores", "Revisão do rastreamento de conversões"]],
  ["estrategia", ["Análise de concorrentes", "Oficina de posicionamento", "Plano de indicadores"]],
  ["estrutura digital", ["Mapa de navegação", "Configuração de mensuração", "Checklist de publicação"]],
  ["projeto completo", ["Cronograma de marcos", "Guia de operação para a equipe", "Sessão de treinamento e repasse"]],
]);

export function deliverableSuggestions(
  scope: string,
  template: CommercialTemplate | undefined,
  edition: CommercialDetails["deliveries"][string] | undefined,
) {
  const standard = !edition || edition.version === template?.version ? template?.labels ?? [] : [];
  const known = new Set(edition?.items.map((item) => normalize(item.label)));
  return [...standard, ...(optionalDeliverables.get(normalize(scope)) ?? [])].filter((label) => {
    const key = normalize(label);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  });
}

export const interactionSchema = z.object({
  happened: crmDay, participants: z.array(text(240)).max(12),
  result: z.enum(["Avançou", "Neutro", "Recusou", "Pendente"]),
  objection: text(500), task: z.boolean(), project: crmId.or(z.literal("")),
}).strict();
export type Interaction = z.infer<typeof interactionSchema>;

export const criteria: Record<DealStage | "Venda", string> = {
  Entrada: "Potencial cliente identificado e contatável.",
  Qualificação: "Aderência ao perfil, necessidade identificada e abertura para conversar.",
  Diagnóstico: "Reunião ou análise realizada, com problema e oportunidade compreendidos.",
  Proposta: "Escopo e investimento apresentados ao cliente.",
  Negociação: "Interesse concreto e condições de contratação em discussão.",
  Venda: "Contratação formalmente confirmada.",
};
export const allStages = [...stages, "Venda"] as const;
export const transitions = [...stages.map((from, i) => ({ from, to: allStages[i + 1] })), { from: "Entrada", to: "Venda" }] as const;
export const originGroups = ["Prospecção", "Indicação", "Espontâneo/pago", "Reativação", "Expansão", "Outras origens"] as const;
export const configurableOrigins = ["", ...originGroups] as const;
export function originGroup(source: string) {
  const key = normalize(source);
  if (/ex-cliente|reativ/.test(key)) return "Reativação";
  if (/expans|upsell|cross.sell/.test(key)) return "Expansão";
  if (/indic|refer/.test(key)) return "Indicação";
  if (/prospec|outbound/.test(key)) return "Prospecção";
  if (/organ|espont|inbound|pago|trafego|site/.test(key)) return "Espontâneo/pago";
  return "Outras origens";
}
export const ratesSchema = z.array(z.object({
  target: z.number().int().min(0).max(100), critical: z.number().int().min(0).max(100),
}).strict().refine(({ target, critical }) => critical <= target)).length(transitions.length);
export const goalsSchema = z.object({
  origin: z.enum(configurableOrigins), from: crmDay, end: crmDay, version: z.number().int().nonnegative(),
  rates: ratesSchema, idleDays: z.number().int().min(1).max(365),
  entries: z.number().int().min(0).max(99999).nullable(),
  proposals: z.number().int().min(0).max(99999).nullable(),
  sales: z.number().int().min(0).max(99999).nullable(),
  contracted: z.number().int().min(0).max(999999999999).nullable(),
}).strict().refine(({ from, end }) => from <= end);
export type Goals = z.infer<typeof goalsSchema>;
export const provisionalRates = [40, 70, 65, 60, 65, 25].map((target) => ({ target, critical: target - 15 }));
export const defaultGoals = (from: string, end: string): Goals => ({
  origin: "", from, end, version: 0, rates: provisionalRates, idleDays: 14,
  entries: null, proposals: null, sales: null, contracted: null,
});

export function toMoneyCents(value: string) {
  if (!value.trim()) return null;
  const clean = value.trim();
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(clean)) return NaN;
  const cents = Math.round(Number(clean.replaceAll(".", "").replace(",", ".")) * 100);
  return cents <= 999999999999 ? cents : NaN;
}

export type FunnelEvent = {
  id: string; deal: string; stage: string | null; kind: string; at: string; note: string;
  source: string; revision: number;
};
type Outcome = "advanced" | "lost" | "pending" | "skipped";
export type ConversionResult = {
  advanced: number; lost: number; pending: number; skipped: number; rate: number | null;
  average: number | null; median: number | null;
  evidence: { id: string; event: string; outcome: Outcome; reason?: string }[];
};
export function funnelConversions(allEvents: FunnelEvent[], from: string, end: string, origin: string): ConversionResult[] {
  const histories = new Map<string, (FunnelEvent & { day: string })[]>();
  for (const event of allEvents) {
    const day = businessDay(new Date(event.at));
    if (day > end) continue;
    const history = histories.get(event.deal) ?? [];
    history.push({ ...event, day });
    histories.set(event.deal, history);
  }
  for (const history of histories.values()) history.sort((a, b) => a.revision - b.revision);
  return transitions.map((transition) => {
    const { from: stage, to } = transition;
    const index = allStages.indexOf(to);
    const totals = { advanced: 0, lost: 0, pending: 0, skipped: 0 };
    const evidence: ConversionResult["evidence"] = [];
    const durations: number[] = [];
    let sum = 0;
    for (const [id, history] of histories) {
      const start = history.findIndex((event) => event.stage === stage);
      const entry = history[start];
      if (!entry || entry.day < from || (origin && originGroup(entry.source) !== origin)) continue;
      const subsequent = history.slice(start + 1);
      const closed = subsequent.findIndex((event) => event.kind === "Perda" || event.kind === "Venda ganha");
      const progression = closed < 0 ? subsequent : subsequent.slice(0, closed + 1);
      const advance = progression.find((event) => event.stage === to);
      const skip = progression.find((event) => allStages.indexOf(event.stage as typeof allStages[number]) > index);
      const loss = progression.find((event) => event.kind === "Perda");
      const last = advance || skip || loss;
      const outcome = advance ? "advanced" : skip ? "skipped" : loss ? "lost" : "pending";
      totals[outcome]++;
      if (advance || (loss && !skip)) {
        const elapsed = Math.max(0, (Date.parse(last!.at) - Date.parse(entry.at)) / 86400000);
        durations.push(elapsed);
        sum += elapsed;
      }
      evidence.push({ id, event: last?.id || entry.id, outcome, ...(outcome === "lost" && loss ? { reason: loss.note } : {}) });
    }
    durations.sort((a, b) => a - b);
    const mid = Math.floor(durations.length / 2);
    const eligible = totals.advanced + totals.lost;
    return {
      ...totals, rate: eligible ? 100 * totals.advanced / eligible : null,
      average: durations.length ? sum / durations.length : null,
      median: durations.length ? (durations[mid] + durations[Math.floor((durations.length - 1) / 2)]) / 2 : null,
      evidence,
    };
  });
}
export function conversionHealth(result: ConversionResult, thresholds: Goals["rates"][number]) {
  if (result.rate === null) return "Sem desfechos";
  if (result.rate >= thresholds.target) return "Saudável";
  if (result.rate >= thresholds.critical) return "Atenção";
  return result.advanced + result.lost >= 20 ? "Crítico" : "Dados insuficientes para alerta crítico";
}
