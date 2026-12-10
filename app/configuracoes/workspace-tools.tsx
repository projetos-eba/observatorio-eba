"use client";

import { useEffect,useState } from "react";
import { ArrowRight,Bell } from "lucide-react";
import { useWorkspaceQuery } from "../workspace/use-query";
import type { Overview } from "../workspace/overview-model";
import type { State as Integrations } from "../integracoes/model";
import type { Performance } from "../performance/model";
import { defaults,destinations,setupApi,setupChanged,type Setup,type SetupView } from "./model";

export function usePreferences(){
  const query=useWorkspaceQuery<SetupView>(setupApi+"?vista=preferencias","Não foi possível carregar preferências.");
  useEffect(()=>{
    const refresh=query.refresh;
    window.addEventListener(setupChanged,refresh);
    return ()=>window.removeEventListener(setupChanged,refresh);
  },[query.refresh]);
  return query.data?.value || defaults;
}

export function WorkspaceAlerts({value}:{value:Setup}){
  const [open,setOpen]=useState(false);
  const enabled=(kind:Setup["notices"][number])=>open && value.notices.includes(kind);
  const overview=useWorkspaceQuery<Overview>(enabled("agenda")||enabled("deadlines")?"/api/visao-geral":"","Não foi possível consultar a agenda.");
  const integration=useWorkspaceQuery<Integrations>(enabled("connections")?"/api/integracoes":"","Não foi possível consultar as conexões.");
  const performance=useWorkspaceQuery<Performance>(enabled("anomalies")||enabled("connections")?"/api/performance":"","Não foi possível consultar a performance.");
  const flags:{id:string;label:string;href:string}[]=[];
  if(overview.data){
    if(enabled("agenda") && overview.data.commitments.some(item=>item.date===overview.data?.today||item.review))
      flags.push({id:"agenda",label:"Há compromissos ou revisões para hoje",href:"/?vista=hoje#prioridades"});
    if(enabled("deadlines") && overview.data.work.some(item=>item.status!=="Concluída"))
      flags.push({id:"deadlines",label:"Há tarefas que pedem atenção",href:"/?vista=hoje#trabalho-hoje"});
  }
  if(enabled("connections") && (integration.data?.connected.some(item=>item.status!=="disconnected"&&(item.error||item.overdue)) ||
    performance.data?.sources.some(item=>item.connected && item.error)))
    flags.push({id:"connections",label:"Há conexões para revisar",href:"/integracoes"});
  if(enabled("anomalies") && performance.data?.anomalies.length)
    flags.push({id:"anomalies",label:"Confira os desvios de performance",href:"/performance"});
  const loading=overview.loading||integration.loading||performance.loading;
  const errors=[overview.error,integration.error,performance.error].filter(error=>error&&![401,403].includes(error.status));
  return <details className="p14-notices" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="icon-action" aria-label="Avisos do HUB"><Bell size={18}/></summary>
    {open && <section className="p14-notice-tray">
      <h2>Avisos do HUB</h2>
      {loading && <p role="status">Consultando avisos…</p>}
      {flags.length>0 && <ul className="p14-access-list">{flags.map(item=><li key={item.id}><a className="p14-subtle-link" href={item.href}>{item.label}<ArrowRight size={15}/></a></li>)}</ul>}
      {!loading && !flags.length && <p>{value.notices.length?"Nenhum aviso disponível agora.":"Você desativou os avisos."}</p>}
      {!!errors.length && <p role="status">Alguns avisos estão temporariamente indisponíveis.</p>}
      <a className="p14-subtle-link" href="/configuracoes">Preferências de avisos</a>
    </section>}
  </details>;
}

export function PersonalShortcuts({value}:{value:Setup}){
  const links=destinations.filter(row=>value.shortcuts.includes(row.id));
  if(!links.length)return null;
  return <nav className="p14-shortcuts" aria-label="Seus atalhos">
    {links.map(row=><a className="crm-secondary" key={row.id} href={row.href}>{row.label}<ArrowRight size={15}/></a>)}
  </nav>;
}
