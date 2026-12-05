export const statuses = ["Planejado", "Em andamento", "Concluído"] as const;
export type Experiment = {
  id: string; revision: number; title: string; hypothesis: string; metric: string; result: string;
  recordId: string; status: typeof statuses[number]; startDate: string; endDate: string; learning?: string;
};
export type DecisionLink = { archived?: boolean; id: string; company: string; client: string; title: string };
export type DecisionPage = { rows: DecisionLink[]; next: boolean };
export type ExperimentData = {
  tests: Experiment[];
  signals: { id: string; title: string }[];
  links: (DecisionLink & { experiment: string })[];
};
