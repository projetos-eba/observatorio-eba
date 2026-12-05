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
  canTrash?: boolean;
  name: string;
  clients: number;
  monthly: number | null;
  returns: number;
  goal: number;
  recommendation: { item: Commitment; reason: string } | null;
  week: string;
  end: string;
  today: string;
  commitments: Commitment[];
  priorities: Commitment[];
};

export const commitmentAction: Record<Commitment["kind"], string> = {
  return: "Registrar retorno",
  handoff: "Abrir oportunidade",
  decision: "Abrir decisão",
  piece: "Ver peça",
};
