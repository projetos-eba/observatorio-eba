export const destinations = [
  { id: "hoje", label: "Hoje", href: "/?vista=hoje" },
  { id: "inbox", label: "Caixa de entrada", href: "/caixa-de-entrada" },
  { id: "projects", label: "Projetos", href: "/projetos" },
  { id: "commercial", label: "CRM comercial", href: "/crm?vista=funil" },
  { id: "content", label: "Planejamento editorial", href: "/conteudo?vista=editorial" },
  { id: "execution", label: "Execução", href: "/execucao" },
  { id: "performance", label: "Performance", href: "/performance" },
] as const;
export const roles = ["Primeiros passos", "Comercial", "Conteúdo", "Operação", "Gestão"] as const;
export const densityOptions = ["Confortável", "Compacta"] as const;
export const noticeKinds = [
  { id: "agenda", label: "Compromissos e revisões" },
  { id: "deadlines", label: "Prazos e bloqueios" },
  { id: "connections", label: "Falhas de conexões" },
  { id: "anomalies", label: "Desvios de performance" },
] as const;
export type Destination = typeof destinations[number]["id"];
export type Role = typeof roles[number];
export type Notice = typeof noticeKinds[number]["id"];
export type Setup = {
  theme: "Adaptive Lime"; density: typeof densityOptions[number]; start: Destination;
  shortcuts: Destination[]; notices: Notice[]; role: Role; guide: "active" | "paused";
};
export const defaults: Setup = {
  theme:"Adaptive Lime", density:"Confortável", start:"hoje", shortcuts:[],
  notices:["agenda","deadlines","connections","anomalies"], role:"Primeiros passos", guide:"active",
};
export type SetupView = {
  admin:boolean; value:Setup; revision:number;
  destinations:Destination[]; roles:Role[];
  steps:{id:string;title:string;description:string;href:string;done:boolean}[];
};
export type AccessView = {
  members:{id:string;name:string}[]; accounts:{id:string;name:string}[]; brands:{id:string;name:string}[];
  member:string; current:string;
  grants:{scope:"admin"|"account"|"brand";target:string;author:string;at:string}[];
  derived:{id:string;label:string;source:string;scope:"account"|"project"}[];
  audit:{command:string;member:string;author:string;scope:string;target:string;action:string;at:string}[];
  page:number; next:boolean;
};
export const setupApi = "/api/configuracoes";
export const setupChanged = "hub-p14-preferencias";
