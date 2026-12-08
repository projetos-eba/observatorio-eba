export const recordKinds = ["note", "capture", "client", "deal", "decision", "piece", "material", "task", "project", "file", "plan", "pico", "experiment"] as const;
export const globalRecordKinds = ["note","capture","client","deal","decision","piece","material","task","project"] as const;
export type RecordKind = typeof recordKinds[number];
export const recordLabels: Record<RecordKind, string> = {
  note: "Anotações", capture: "Capturas", client: "Clientes", deal: "Oportunidades",
  decision: "Decisões", piece: "Conteúdo", material: "Biblioteca", task: "Tarefas",
  project: "Projetos", file: "Arquivos", plan: "Planos", pico: "Planos PICO", experiment: "Experimentos",
};
export type RecordRef = { kind: RecordKind; id: string; scope: string };
export type WorkspaceRecord = RecordRef & { title: string; excerpt: string; href: string; favorite: boolean; subtype?: string; due?: string };
export type RecordGroup = { kind: RecordKind; items: WorkspaceRecord[]; more: boolean };
export type RecoveryLists = { favorites: WorkspaceRecord[]; recent: WorkspaceRecord[] };
export const recordKey = ({ kind, id, scope }: RecordRef) => JSON.stringify([kind, scope, id]);
