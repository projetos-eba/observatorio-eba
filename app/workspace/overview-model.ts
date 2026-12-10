import type { Task } from "../execucao/model";

export const defaultReturnGoal = 8;

export type Commitment = {
  id: string;
  title: string;
  summary: string;
  date: string;
  kind: "return" | "handoff" | "decision" | "piece";
  href: string;
  review?: boolean;
  impact: "Alto" | "Médio" | "Baixo";
  urgency?: "Atrasado" | "Hoje" | "Em breve" | "Revisão";
  lastContact?: string;
};

export type Overview = {
  p13Due?:boolean;
  canTrash?: boolean;
  name: string;
  clients: number;
  monthly: number | null;
  returns: number;
  returnsByDay: { date: string; count: number }[];
  goal: number;
  recommendation: { item: Commitment; reason: string } | null;
  week: string;
  end: string;
  today: string;
  commitments: Commitment[];
  priorities: Commitment[];
  work: (Pick<Task, "id" | "title" | "due" | "status" | "company"> & { client: string })[];
  editorial: { id: string; brand: string; title: string; status: string }[];
  study: { id: string; brand: string; title: string; kind: string } | null;
  activeClients: { id: string; name: string; total: number; completed: number }[];
};
