import type { RecordRef, WorkspaceRecord } from "../workspace/records";

export const categories = ["Campanha", "Conteúdo", "Planejamento", "Outro"] as const;
export const statuses = ["Em andamento", "Pausado", "Concluído"] as const;
export type ProjectStatus = "Rascunho" | "Arquivado" | typeof statuses[number];

export type Option = { id: string; name: string };
export type DeliveryStep = { id: string; title: string; due: string; done: boolean; task?: string };
export type ProjectDocument = {
  title: string;
  objective: string;
  category: typeof categories[number];
  type: "interno" | "cliente";
  company: string;
  owner: string;
  due: string;
  members: string[];
  deliveries: DeliveryStep[];
  step: number;
};
export type ProjectCard = Omit<ProjectDocument, "members" | "deliveries" | "step"> & {
  id: string; status: ProjectStatus; revision: number; ownerName: string; companyName: string;
  completed: number; total: number; counts: { note: number; task: number; material: number };
};
export type Relation = { item: WorkspaceRecord; revision: number; linked: boolean };
export type ProjectTimeline = { id: string; action: string; detail: string; at: string; item?: WorkspaceRecord };
export type ProjectDetail = ProjectCard & {
  document: ProjectDocument; manageable: boolean; team: Option[]; records: Relation[];
  timeline: ProjectTimeline[]; companyHref: string; me: string;
};
export type ProjectList = { projects: ProjectCard[]; accounts: Option[]; members: Option[]; me: string; next: boolean };
export type ContextData = {
  item?: WorkspaceRecord;
  relations: Relation[];
  candidates: WorkspaceRecord[];
  origins: WorkspaceRecord[];
  more?: boolean;
  taskOptions?: { project: string; title: string; team: Option[]; brand: string; experiment: boolean };
};
export type ContextRef = RecordRef;

export const projectRef = (id: string): RecordRef => ({ kind: "project", scope: "", id });
export const projectHref = (id: string) => "/projetos?" + new URLSearchParams({ id });
export const percent = (completed: number, total: number) => total ? Math.round(100 * completed / total) : null;
export const nextDelivery = (items: DeliveryStep[]) => items.filter(item => !item.done).sort((a, b) =>
  (a.due || "9999").localeCompare(b.due || "9999"));

export const templates = {
  Campanha: ["Definir conceito e mensagem", "Produzir as peças principais", "Revisar e aprovar", "Publicar e acompanhar"],
  Conteúdo: ["Definir a pauta", "Produzir o conteúdo", "Revisar e publicar"],
  Planejamento: ["Levantar o contexto", "Definir prioridades", "Validar o plano"],
  "Em branco": [],
} as const;
export type Template = keyof typeof templates;
