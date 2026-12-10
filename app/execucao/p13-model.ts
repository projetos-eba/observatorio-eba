import { offsetDay } from "../crm/model";

export const frequencies = ["Diária", "Semanal", "Quinzenal", "Mensal"] as const;
export const allocationMethods = ["Horas realizadas", "Divisão igual"] as const;
export const costKinds = ["Custo direto", "Implantação", "Mão de obra variável", "Taxas", "Impostos", "Fixo direto"] as const;
export const tableNames = ["delivery_tasks", "internal_tasks", "execution_personal_tasks"] as const;
export type TaskTable = typeof tableNames[number];
export type Context = {company:string; project:string};
export type RecordEntry<T> = Context & {id:string;revision:number;task:string;member:string;period:string;actor:string;created:string;data:T};
export type Series = {title:string;owner:string;start:string;effective:string;frequency:typeof frequencies[number];active:boolean;checklist:string[];estimate:number|null};
export type Effort = {activity:string;day:string;minutes:number;notes:string;rework:boolean;voided:boolean;legacy?:boolean};
export type Booking = {minutes:number};
export type Cost = {id:string;kind:typeof costKinds[number];description:string;amount:number};
export type Budget = {revenue:number|null;estimate:number|null;received:number|null;hourly:number|null;costs:Cost[];complete:boolean};
export type Pool = {amount:number;method:typeof allocationMethods[number];companies:string[]};
export type Policy = {warning:number;overload:number;margin:number};
export const defaultPolicy:Policy = {warning:85,overload:100,margin:20};
export type CapacityRow = {id:string;name:string;available:number|null;estimated:number;committed:number;actual:number;unestimated:number;
  bookedTasks:{id:string;title:string;minutes:number}[];uncommitted:number;overdue:number;blocked:number;rework:number};
export type FinanceLine = { id:string;label:string;amount:number;kind:string;href?:string };
export type FinanceRow = Context & {name:string;monthly:number|null;oneTime:number|null;revenue:number|null;estimate:number|null;received:number|null;
  costs:number;variable:number;fixed:number;allocated:number;labor:number|null;actual:number;plannedMinutes:number;rework:number;overdue:number;
  contribution:number|null;operating:number|null;margin:number|null;operatingMargin:number|null;partial:string[];lines:FinanceLine[];
  allocationBase:number;allocationBasis:string;budget?:RecordEntry<Budget>};
export type Closing = {month:string;rows:FinanceRow[];projects:FinanceRow[];pool?:RecordEntry<Pool>;unallocated:number;generated:string};
export type ProjectOption = Context & {id:string;name:string;members:string[]};
export type EffortRow = RecordEntry<Effort> & {title:string};
export type P13Data = {week:string;weeks:number;month:string;today:string;me:string;admin:boolean;policy:Policy;policyRevision:number;
  projects:ProjectOption[];series:RecordEntry<Series>[];capacity:CapacityRow[];efforts:EffortRow[];totals:CapacityRow;
  pool?:RecordEntry<Pool>;closing?:Closing;closingRevision:number;closingHistory:{revision:number;created:string}[];
  budgets:RecordEntry<Budget>[];pendingSync:boolean;
  bookings:RecordEntry<Booking>[];
  taskChoices:(Context & {id:string;title:string;owner:string;actual:number|null;estimate:number|null;status:string;logged:boolean})[];
};
export const minutesLabel=(value:number|null)=>value===null ? "A definir" : (value/60).toLocaleString("pt-BR",{maximumFractionDigits:2})+" h";
export const percent=(value:number|null)=>value===null ? "—" : value.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%";

export function nextOccurrence(series: Pick<Series,"start"|"frequency">, at:string) {
  const elapsed = Math.max(0, Math.round((Date.parse(at)-Date.parse(series.start))/86400000));
  if(series.frequency!=="Mensal") {
    const step=series.frequency==="Diária" ? 1 : series.frequency==="Semanal" ? 7 : 14;
    return offsetDay(series.start,Math.ceil(elapsed/step)*step);
  }
  const original=Number(series.start.slice(8));
  const next=new Date(Math.max(Date.parse(series.start),Date.parse(at)));
  next.setUTCDate(1);
  function dateForMonth() {
    const last=new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth()+1,0)).getUTCDate();
    return offsetDay(next.toISOString().slice(0,10),Math.min(original,last)-1);
  }
  const candidate=dateForMonth();
  if(candidate>=at && candidate>=series.start)return candidate;
  next.setUTCMonth(next.getUTCMonth()+1);
  return dateForMonth();
}

export function allocate(amount:number,weights:{id:string;weight:number}[]):Map<string,number> {
  const total=weights.reduce((sum,item)=>sum+item.weight,0);
  if(!total)return new Map();
  const parts=weights.filter(row=>row.weight>0).map(({id,weight})=>{
    const numerator=BigInt(amount)*BigInt(weight);
    return {id,cents:Number(numerator/BigInt(total)),remainder:numerator%BigInt(total)};
  });
  parts.sort((a,b)=>a.remainder===b.remainder ? a.id.localeCompare(b.id) : a.remainder>b.remainder ? -1 : 1);
  const remaining=amount-parts.reduce((sum,row)=>sum+row.cents,0);
  return new Map(parts.map((row,index)=>[row.id,row.cents+Number(index<remaining)]));
}
