export const providers = ["meta_ads", "google_ads", "ga4", "search_console"] as const;
export type Provider = typeof providers[number];
export const googleProviders = ["google_ads", "ga4", "search_console"] as const;
export type GoogleProvider = typeof googleProviders[number];
export type GoogleSetup = {
  configured: boolean; vault: boolean; email: string; revision: number; updatedAt: string;
  services: Record<GoogleProvider, "pending" | "authorized" | "expired">;
};
export type GoogleResource = { resource: string; name: string; currency?: string; manager?: string; linkedCompany?: string };
export const providerNames: Record<Provider, string> = {
  meta_ads: "Meta Ads", google_ads: "Google Ads", ga4: "Google Analytics 4", search_console: "Search Console",
};
export const catalog = {
  spend: { name: "Investimento", unit: "Moeda da conta", attribution: "Gasto registrado pela plataforma de mídia" },
  paidImpressions: { name: "Impressões pagas", unit: "Impressões", attribution: "Exibições reportadas em Meta Ads ou Google Ads" },
  paidClicks: { name: "Cliques pagos", unit: "Cliques", attribution: "Cliques reportados em Meta Ads ou Google Ads" },
  adConversions: { name: "Conversões no Google Ads", unit: "Conversões", attribution: "Conversões atribuídas pelo Google Ads conforme a configuração da conta" },
  sessions: { name: "Sessões", unit: "Sessões", attribution: "Sessões da propriedade GA4" },
  keyEvents: { name: "Eventos-chave", unit: "Eventos", attribution: "Eventos-chave da propriedade GA4, em todos os canais" },
  organicClicks: { name: "Cliques orgânicos", unit: "Cliques", attribution: "Cliques na pesquisa web do Google" },
  organicImpressions: { name: "Impressões orgânicas", unit: "Impressões", attribution: "Impressões na pesquisa web do Google" },
  opportunities: { name: "Oportunidades criadas", unit: "Oportunidades", attribution: "Criação registrada no CRM, sem atribuição a campanhas" },
} as const;
export type Metric = keyof typeof catalog;
export const anomalyChecks: Partial<Record<Metric, string>> = {
  spend: "Confira mudanças de orçamento, lances ou pausas nas campanhas.",
  paidImpressions: "Confira a entrega das campanhas, os limites do orçamento e o status dos anúncios.",
  paidClicks: "Confira a entrega, as alterações nos anúncios e possíveis mudanças no tráfego.",
  adConversions: "Compare cliques e confira as ações de conversão e a tag.",
  sessions: "Confira a origem do tráfego, o funcionamento do site e a tag do GA4.",
  keyEvents: "Confira a configuração dos eventos-chave e se as tags continuam disparando.",
  organicClicks: "Confira as consultas e as páginas que mais mudaram no Search Console.",
  organicImpressions: "Confira a indexação das páginas e mudanças nas consultas de pesquisa.",
};
export const goalMetrics = ["opportunities", "sessions", "organicClicks", "keyEvents"] as const;
export type GoalMetric = typeof goalMetrics[number];
export type Daily = {
  day: string; campaign: string; name: string; values: Partial<Record<Metric, number>>;
};
export type SourceConfig = { name: string; currency?: string; manager?: string };
export type Source = {
  id: string; provider: Provider; resource: string; company: string; name: string; currency?: string;
  googleShared?: number; synced: string; pendingWindows?: number; connected?: number; fromDay: string; throughDay: string; error: string;
};
export const campaignPageSize = 30;
export type CampaignPage = { rows: MetricRow[]; next: boolean };
export type MetricRow = {
  source: string; provider: Provider; resource: string; company: string; campaign: string; name: string;
  currency: string; first: string; last: string; days: number; campaigns?: number; values: Partial<Record<Metric, number>>; coverage?: Partial<Record<Metric, number>>;
};
export type Review = {
  company: string; week: string; generated: string; opportunities: number; rows: MetricRow[];
  pending?: { provider: Provider; resource: string }[];
  decisions: { id: string; step: string; status: string }[];
};
export type Performance = {
  readOnly?: boolean;
  accounts: { id: string; name: string }[]; admin: boolean; from: string; through: string; quarter: string;
  rows: MetricRow[]; sources: Source[]; opportunities: { company: string; value: number }[];
  targets: { company: string; metric: GoalMetric; target: number; actual: number | null; projection: number | null; observedThrough: string; trend: { week: string; value: number }[] }[];
  anomalySources?: string[];
  anomalies: { source: string; company: string; metric: Metric; day: string; value: number; expected: number; samples: number }[];
  reviews: Review[];
};
export const dayGap = (end: string, start: string) => (Date.parse(end) - Date.parse(start)) / 86_400_000;
export const quarterOf = (date: string) => date.slice(0, 4) + "-Q" + Math.ceil(Number(date.slice(5, 7)) / 3);
export function quarterDates(quarter: string) {
  const year = Number(quarter.slice(0, 4));
  const index = Number(quarter.slice(-1)) - 1;
  const date = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
  return { start: date(year, index * 3, 1), end: date(year, index * 3 + 3, 0) };
}

export type DailySeries = { name: string; currency: string; provider: Provider; points: { day: string; value: number | null }[] };

export function googleConnectionsHref(company = "", provider = "") {
  const query = new URLSearchParams({ grupo: "google" });
  if (company) query.set("cliente", company);
  if (provider) query.set("app", provider);
  return "/integracoes?" + query + "#fontes-google";
}

export function googleSetupHref(company = "", provider = "") {
  const query = new URLSearchParams({ grupo: "google", etapa: "configuracao" });
  if (company) query.set("cliente", company);
  if (provider) query.set("app", provider);
  return "/integracoes?" + query + "#configuracao-google";
}
