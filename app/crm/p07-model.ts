import { z } from "zod";
import { crmDay, crmId } from "./p06-model";

const text = (max: number) => z.string().trim().min(1).max(max);
export const channels = ["E-mail", "WhatsApp", "Ligação", "Reunião"] as const;
export const reasons = ["Projeto concluído", "Pausa no projeto", "Corte de orçamento", "Mudança de equipe", "Sem demanda no período", "Outro"] as const;
export const priorities = ["Alta", "Média", "Baixa"] as const;
export const permissions = ["authorized", "unknown", "declined"] as const;
export const outcomes = ["Sem resposta", "Resposta recebida", "Interesse recuperado", "Desinteresse"] as const;
export const goals = ["Retomar relacionamento", "Apresentar novo serviço", "Convidar para conversa"] as const;
export const statuses = { active: "Em reativação", paused: "Pausada", completed: "Concluída", canceled: "Cancelada", replied: "Respondeu", interested: "Reativado", declined: "Desinteresse" } as const;
export const filters = ["ready", "review", "running", "recovered", "closed"] as const;

export const profileSchema = z.object({
  company: text(240), previousDeal: text(240), contact: text(240),
  ended: crmDay, reason: z.enum(reasons), priority: z.enum(priorities),
  channels: z.array(z.enum(channels)).max(channels.length).transform((items) => [...new Set(items)]),
  permission: z.enum(permissions), evidence: text(600),
});
const stepSchema = z.object({ label: text(90), channel: z.enum(channels), message: text(1500), days: z.number().int().min(1).max(90) });
export const programSchema = z.object({
  title: text(60), goal: z.enum(goals), owner: text(240), firstDay: crmDay,
  steps: z.array(stepSchema).min(1).max(8),
});
export const draftSchema = z.object({
  step: z.number().int().min(0).max(3), program: z.object({
    title: z.string().max(60), goal: z.enum(goals), owner: z.string().max(240), firstDay: crmDay,
    steps: z.array(z.object({
      label: z.string().max(90), channel: z.enum(channels), message: z.string().max(1500), days: z.number().int().min(1).max(90),
    })).min(1).max(8),
  }), companies: z.array(text(240)).max(20),
});

export const runId = z.string().min(3).max(278);
const change = { request: crmId, revision: z.number().int().nonnegative() };
export const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("profile"), ...change, profile: profileSchema }),
  z.object({ action: z.literal("draft"), id: crmId, revision: change.revision, draft: draftSchema }),
  z.object({ action: z.literal("start"), id: crmId, revision: change.revision }),
  z.object({ action: z.literal("pause"), ...change, run: runId }),
  z.object({ action: z.literal("resume"), ...change, run: runId, due: crmDay }),
  z.object({ action: z.literal("complete"), ...change, run: runId }),
  z.object({ action: z.literal("cancel"), ...change, run: runId }),
  z.object({ action: z.literal("contact"), ...change, run: runId, step: z.number().int().min(0).max(7),
    channel: z.enum(channels), happened: crmDay, note: text(1500), outcome: z.enum(outcomes), next: z.string().trim().max(500),
    due: z.union([z.literal(""), crmDay]), project: z.union([crmId, z.literal("")]) }),
  z.object({ action: z.literal("acknowledge"), ...change, run: runId }),
  z.object({ action: z.literal("link"), ...change, run: runId, deal: text(240) }),
]);

export type ReactivationProfile = z.output<typeof profileSchema> & { revision: number };
export type ReactivationProgram = z.infer<typeof programSchema>;
export type ReactivationDraft = z.infer<typeof draftSchema>;
export type ReactivationCommand = z.input<typeof commandSchema>;
export type ReactivationRun = {
  id: string; company: string; contact: string; owner: string; ownerName: string;
  program: ReactivationProgram; started: string; status: keyof typeof statuses; step: number; revision: number;
  due: string | null; deal: string | null;
};
export type ReactivationRow = {
  id: string; name: string; service: string; previousDeal: string;
  lastContact: string | null; historicalValue: number | null;
  reason: string | null; priority: string | null; ownerName: string | null;
  run: string | null; status: keyof typeof statuses | null; due: string | null;
  eligible: boolean; bucket: (typeof filters)[number];
};
export type ReactivationDetail = {
  row: ReactivationRow; profile: ReactivationProfile | null; run: ReactivationRun | null;
  contacts: { id: string; name: string; email: boolean; phone: boolean }[];
  events: { id: string; author: string; at: string; kind: string; note: string; outcome?: string; happened?: string; channel?: string; next?: string; due?: string; project?: string }[];
  opportunities: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  canManage: boolean;
};
export type ReactivationAgendaItem = {
  id: string; company: string; name: string; due: string; title: string; channel: string; kind: "sequence"|"manual";
};
export const reactivationUrl = "/crm?vista=funil&secao=reativacao";
export const reactivationApi = "/api/crm/reativacao";

export function template(goal: ReactivationProgram["goal"], channel: (typeof channels)[number]): ReactivationProgram["steps"] {
  return [
    { label: "Reaproximação", channel, days: 3, message: "Olá, {nome}! Gostaria de saber como está a {empresa} desde que trabalhamos com {serviço}." },
    { label: "Valor e novidade", channel, days: 3, message: goal === "Apresentar novo serviço"
      ? "Olá, {nome}! Tenho uma novidade que pode ser relevante para a {empresa}. Posso te contar mais?"
      : "Olá, {nome}! Pensei em uma ideia para a {empresa} com base no nosso trabalho anterior. Posso compartilhar?" },
    { label: "Convite para conversa", channel, days: 3, message: "Se fizer sentido para a {empresa}, podemos marcar uma conversa breve para alinhar o momento atual." },
  ];
}
export function messageFor(message: string, name: string, company: string, service: string) {
  const values = { nome: name, empresa: company, serviço: service };
  return message.replace(/\{(nome|empresa|serviço)\}/g, (_, key: keyof typeof values) => values[key]);
}
