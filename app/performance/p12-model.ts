import { catalog, type Metric, type Source, type Review } from "./model";

export const units = { ...catalog,
  contracted: {name:"Valor pontual contratado",unit:"BRL",attribution:"Valor pontual registrado nas vendas ganhas do CRM"},
  winRate: {name:"Conversão em venda",unit:"%",attribution:"Vendas ganhas entre oportunidades com desfecho na coorte de entrada"},
  ticket: {name:"Ticket médio pontual",unit:"BRL",attribution:"Valor pontual contratado dividido pelo número de vendas ganhas"},
};
export type IndicatorMetric = keyof typeof units;
export const providerMetrics: Record<Source["provider"], readonly Metric[]> = {
  meta_ads:["spend","paidImpressions","paidClicks"],google_ads:["spend","paidImpressions","paidClicks","adConversions"],
  ga4:["sessions","keyEvents"],search_console:["organicClicks","organicImpressions"],
};
export const crmMetrics = ["contracted","opportunities","winRate","ticket"] as const;
export const windows = ["7 dias","30 dias","Trimestre"] as const;
export const alertStates = ["Em investigação","Resolvido","Dispensado"] as const;
export const reportStates = ["Rascunho","Em revisão","Aprovado"] as const;
export const evidenceStates = ["Adequado","Abaixo da meta","Desvio","Dados insuficientes","Sem dados","Desatualizado","Falha de integração"] as const;
export const dispositions = ["Evidência encontrada","Inconclusiva"] as const;
export type Range = {from:string;through:string};
export type Indicator = {
  name:string; metric:IndicatorMetric; source:string; unit:string; window:typeof windows[number];
  direction:"min"|"max"; target:number; tolerance:number; minimum:number; active:boolean;
};
export type Evidence = Range & {
  company:string; source:string; label:string; metric:IndicatorMetric; unit:string; value:number|null;
  target:number|null; threshold:number|null; coverage:number; expectedDays:number; sample:number|null; minimum:number;
  synced:string; observedThrough:string; status:typeof evidenceStates[number]; reason:string; action:string;
  rule:string; ruleRevision:number; ruleId?:string;
};
export type Investigation = {
  evidence:Evidence; status:typeof alertStates[number];
  hypothesis:string; checklist:string[]; notes:string; conclusion:string; disposition:typeof dispositions[number];
  experiment?:{id:string;revision:number};
};
export type ReportText = { title:string; summary:string; positives:string; bottlenecks:string; limitations:string; actions:string };
export type ReportSnapshot = Range & {
  company:string; account:string; created:string; current:Reading; prior:Reading;
  evidence:Evidence[]; investigations:{id:string; revision:number; conclusion:string; decision?:DecisionLink}[];
  weekly?:{week:string;generated:string};
};
export type ExecutiveReport = { status:typeof reportStates[number]; text:ReportText; snapshot:ReportSnapshot };
export type Entry<T> = {id:string;company:string;revision:number;author:string;created:string;data:T};
export type DecisionLink = {decision:string;version:number;investigation:string;revision:number};
export type Commercial = {
  entries:number; sales:number; contracted:number; winRate:number|null; ticket:number|null; denominator:number;
  stages:{label:string; count:number}[]; trend:{day:string; value:number}[];
};
export type Reading = Range & {
  crm:Commercial; opportunities:number; media:{source:string; label:string; unit:string; metric:Metric; value:number;coverage:number|null}[];
};
export type P12Data = {
  hasCommercialHistory:boolean;
  indicators:Entry<Indicator>[]; investigations:Entry<Investigation>[]; reports:Entry<ExecutiveReport>[];
  signals:{id:string;data:Evidence}[]; current:Reading; prior:Reading; decisions:DecisionLink[];
  weeks:Pick<Review,"week"|"generated">[];
};
export const sourceName = (source?:Source) => source?.name || "CRM comercial";
export const number = (value:number) => value.toLocaleString("pt-BR",{maximumFractionDigits:2});
export const showNumber = (value:number|null, unit:string) => value === null ? "—" :
  /^[A-Z]{3}$/.test(unit) ? new Intl.NumberFormat("pt-BR",{style:"currency",currency:unit}).format(value) :
    number(value)+(unit==="%" ? "%" : "");
export function investigationHref(company:string,id:string,revision?:number) {
  return "/performance?" + new URLSearchParams({cliente:company,investigacao:id,...(revision ? {revisao:String(revision)} : {})})+"#investigacoes";
}
