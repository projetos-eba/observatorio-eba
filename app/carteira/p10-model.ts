import { niches, pico, type Stage } from "./model";

export const relationships = ["Novo cliente", "Cliente em evolução", "Cliente estratégico"] as const;
export const priorityLevels = ["Baixa", "Média", "Alta"] as const;
export const stages = {
  Posicionar: "Fortalecer o posicionamento e os diferenciais.",
  Impulsionar: "Ampliar o alcance e gerar demanda qualificada.",
  Converter: "Transformar oportunidades em clientes.",
  Otimizar: "Melhorar os resultados, a eficiência e a rentabilidade.",
} satisfies Record<Stage, string>;
export const suggestionsByStage = {
  Posicionar: ["Revisar proposta de valor", "Mapear diferenciais competitivos", "Analisar consistência da comunicação"],
  Impulsionar: ["Revisar canais de aquisição", "Testar novos criativos", "Avaliar distribuição do conteúdo"],
  Converter: ["Revisar formulários e pontos de captura", "Avaliar o processo de atendimento", "Investigar motivos de abandono"],
  Otimizar: ["Revisar custos e alocação de recursos", "Analisar experimentos e resultados", "Padronizar o que funciona"],
} satisfies Record<Stage, string[]>;
export type Onboarding = {
  name: string; niche: (typeof niches)[number]; segment: string; owner: string;
  contact: string; email: string; phone: string; relationship: typeof relationships[number];
  service: string; cycle: string; situation: string; objective: string; stage: Stage;
  metric: number; target: string; step: number; complete: boolean;
};
export type Commitment = {
  id: string; title: string; owner: string; due: string; done: boolean;
  task?: string; taskStatus?: string; decision?: string; suggestion?: string;
};
export type Plan = {
  title: string; situation: string; stage: Stage; objective: string; metric: string;
  target: string; start: string; due: string; owner: string; project: string; actions: Commitment[];
};
export type Minute = {
  title: string; day: string; owner: string; participants: string[]; objective: string;
  evidence: string; discussed: string; nextReview: string; plan: string;
  status: "Rascunho" | "Concluída" | "Precisa revisar";
  actions: Commitment[]; comments: { text: string; author: string; at: string }[];
};
export type Suggestion = { title: string; stage: Stage; service: string; criteria: string; priority: typeof priorityLevels[number] };
export type Focus = { stage: Stage; reason: string };
export type RecordData = { onboarding: Onboarding; plan: Plan; minute: Minute; suggestion: Suggestion; focus: Focus };
export type RecordKind = keyof RecordData;
export type ClientRecord<K extends RecordKind = RecordKind> = {
  id: string; kind: K; company: string; revision: number; at: string; author: string; data: RecordData[K];
};
export type MinuteDecision = { minute: string; decision: string; version: number; title: string };
export type ClientProject = { id: string; company: string; title: string; status: string };
export type ClientContact = { id: string; company: string; name: string; email: string; phone: string };
export type P10Data = {
  records: { [K in RecordKind]: ClientRecord<K>[] };
  decisions: MinuteDecision[];
  projects: ClientProject[];
  contacts: ClientContact[];
  revisions: { revision: number; author: string; at: string; status: Minute["status"] }[];
};
export const blankOnboarding: Onboarding = {
  name: "", niche: niches[niches.length - 1], segment: "", owner: "", contact: "", email: "", phone: "",
  relationship: relationships[0], service: "", cycle: "", situation: "", objective: "", stage: pico[0],
  metric: 0, target: "", step: 0, complete: false,
};
export const blankPlan: Plan = { title: "", situation: "", stage: pico[0], objective: "", metric: "", target: "", start: "", due: "", owner: "", project: "", actions: [] };
export const blankMinute: Minute = { title: "", day: "", owner: "", participants: [], objective: "", evidence: "", discussed: "", nextReview: "", plan: "", status: "Rascunho", actions: [], comments: [] };

export const p10Url = (company: string, tab: string) => "/carteira?" + new URLSearchParams({ vista: "contas", conta: company, aba: tab });
