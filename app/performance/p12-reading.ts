import { commercialEvents } from "../crm/commercial-events";
import { businessDay, offsetDay } from "../crm/model";
import { dealScope, type WorkspaceSession } from "../crm/session";
import { allStages, funnelConversions, type FunnelEvent } from "../crm/p06-model";
import { observations } from "./consultation";
import { dayGap, providerNames,type MetricRow } from "./model";
import type { Commercial, Range, Reading } from "./p12-model";
import type { Scope } from "./report";

type Event = FunnelEvent & { once:number|null;company:string|null };

export function commercial(events:Event[],{from,through}:Range):Commercial {
  const window=events.filter(event=>businessDay(new Date(event.at))>=from);
  const sales=new Map(window.filter(event=>event.kind==="Venda ganha").map(event=>[event.deal,event]));
  const booked=[...sales.values()].reduce((sum,event)=>sum+(event.once ?? 0),0)/100;
  const cohort=new Set(window.filter(event=>event.stage==="Entrada" && event.kind==="Cadastro").map(event=>event.deal));
  const funnel=funnelConversions(events,from,through,"").at(-1);
  const latest=new Map(window.filter(event=>event.stage && cohort.has(event.deal)).map(event=>[event.deal,event.stage]));
  const byDay=new Map<string,number>();
  for(const sale of sales.values()) {
    const day=businessDay(new Date(sale.at));byDay.set(day,(byDay.get(day)||0)+(sale.once ?? 0)/100);
  }
  return {entries:cohort.size,sales:sales.size,contracted:booked,winRate:funnel?.rate ?? null,
    denominator:(funnel?.advanced || 0)+(funnel?.lost || 0),ticket:sales.size ? booked/sales.size : null,
    stages:allStages.map(label=>({label,count:[...latest.values()].filter(stage=>stage===label).length})),
    trend:Array.from({length:dayGap(through,from)+1},(_,i)=>{const day=offsetDay(from,i);return {day,value:byDay.get(day)||0};})};
}

function periodReading(range:Range,events:Event[],rows:MetricRow[],opportunities:number):Reading {
  const media:Reading["media"]=[];
  for(const row of rows) {
    for(const [key,value] of Object.entries(row.values)) {
      const metric=key as Reading["media"][number]["metric"];
      media.push({source:row.source,label:providerNames[row.provider]+" · "+row.name,unit:metric==="spend" ? row.currency : "",
        metric,value,coverage:row.coverage?.[metric] ?? 0});
    }
  }
  return {...range,crm:commercial(events,range),opportunities,media};
}

async function inputs(session:WorkspaceSession,scope:Scope,range:Range,company:string){
  const {from,through}=range;
  const deals=dealScope(session,"d");
  const visible=company ? {sql:`(${deals.sql}) AND d.company=?`,args:[...deals.args,company]} : deals;
  const [events,result]=await Promise.all([
    commercialEvents(session.db,visible,from,through).all<Event>(),observations(session.db,scope,from,through),
  ]);
  return {events:events.results,...result};
}

export async function readPeriod(session:WorkspaceSession,scope:Scope,range:Range,company="",source=""):Promise<Reading> {
  const data=await inputs(session,scope,range,company);
  return periodReading(range,data.events,source ? data.rows.filter(row=>row.source===source) : data.rows,
    data.opportunities.reduce((sum,row)=>sum+row.value,0));
}

export async function readAccountPeriods(session:WorkspaceSession,scope:Scope,range:Range,company:string){
  const data=await inputs(session,scope,range,company);
  const events=Map.groupBy(data.events,event=>event.company);
  const rows=Map.groupBy(data.rows,row=>row.company);
  const opportunities=new Map(data.opportunities.map(row=>[row.company,row.value]));
  return (id:string)=>periodReading(range,events.get(id) || [],rows.get(id) || [],opportunities.get(id) || 0);
}
