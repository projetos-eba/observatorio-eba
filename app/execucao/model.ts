export const taskKinds = ["Site", "Campanha", "Solicitação", "Onboarding"] as const;
export const taskStatuses = ["A fazer", "Em andamento", "Bloqueada", "Concluída"] as const;

export type Task = {
  id: string;
  company: string;
  deal: string | null;
  minute?: string | null;
  decision?: string | null;
  project?: string;
  projectTitle?: string;
  description?: string;
  priority?: "Baixa" | "Média" | "Alta";
  checklist?: { id: string; text: string; done: boolean }[];
  owner: string;
  title: string;
  kind: typeof taskKinds[number];
  status: typeof taskStatuses[number];
  due: string;
  estimate: number | null;
  actual: number | null;
  revision: number;
};
export type Option = { id: string; name: string };
export type Delivery = {
  readOnly?: boolean;
  tasks: Task[];
  total: number;
  stats: { today:number;week:number;overdue:number;blocked:number };
  month: string;
  week: string;
  today: string;
  members: Option[];
  accounts: Option[];
  admin: boolean;
  me: string;
  capacity: { owner: string; pending: number; blocked: number; overdue: number; estimated: number; unestimated: number; available: number | null }[];
  finance: { company: string; recurring: number | null; revenue: number | null; costs: number | null; hourly: number | null; revision: number; actual: number; missing: number; completed: number }[];
};
