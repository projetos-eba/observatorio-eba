import type { OriginLink, Pointer } from "../radar/flow-model";

export const statuses = ["Planejado", "Em andamento", "Concluído"] as const;
export const contexts = ["Conteúdo", "Comercial", "Biblioteca", "Operação"] as const;
export const outcomes = ["Observado", "Inconclusivo"] as const;
export const nextSteps = ["Repetir", "Ajustar", "Descartar"] as const;
export type Experiment = {
  id: string; revision: number; title: string; hypothesis: string; metric: string; result: string;
  recordId: string; status: typeof statuses[number]; startDate: string; endDate: string; learning?: string;
  flow?: number; author?: string; updated?: string; example?: boolean;
  context?: typeof contexts[number]; company?: string; project?: string; theme?: string; owner?: string;
  variable?: string; variants?: { a: string; b: string }; methodology?: string; objective?: string;
  reviewDate?: string; sourceRevision?: number; reference?: Pointer; parent?: Pointer; repeat?: "Repetir" | "Ajustar";
  tasks?: { id:string; title:string; done:boolean }[];
  evidence?: { id: string; note: string; url: string; at: string; author: string }[];
  outcome?: typeof outcomes[number]; limitations?: string; nextStep?: typeof nextSteps[number];
  completed?: string;
};
export type DecisionLink = { archived?: boolean; id: string; company: string; client: string; title: string; version?: number };
export type DecisionPage = { rows: DecisionLink[]; next: boolean };
export type Option = { id: string; title: string };
export type ExperimentData = {
  tests: Experiment[];
  signals: { id: string; title: string }[];
  links: (DecisionLink & { experiment: string })[];
  members: Option[]; clients: Option[]; projects: (Option & { company: string })[]; me: string;
  references: Record<string, OriginLink>;
};
