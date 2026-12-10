"use client";

import { useState } from "react";
import { Activity,ArrowRight,ClipboardList,FileText,Plus,Search,Target } from "lucide-react";
import { dateLabel } from "../crm/model";
import { AccentSurface } from "../workspace/accent-surface";
import { workspaceError,writeWorkspace } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import { decisionHref,IndicatorForm,InvestigationForm,Message,ProposeDecision,ReportEditor } from "./p12-forms";
import { FirstSetup,Overview } from "./p12-overview";
import { googleConnectionsHref,type Performance } from "./model";
import { showNumber,type Entry,type Investigation,type P12Data,type Range } from "./p12-model";

type WorkspaceResult=Omit<P12Data,"weeks">&{reportId:string;weeks:(P12Data["weeks"][number]&{reportId:string})[]};
type Dialog={kind:"indicator"|"investigation"|"decision"|"report";id:string;revision?:number};
const api="/api/performance/p12";
const periodLabel=({from,through}:Range)=>dateLabel(from)+" a "+dateLabel(through);

export function usePerformanceDashboard(performance:Performance|undefined,company:string,source:string) {
  const query=performance && !performance.readOnly ? api+"?"+new URLSearchParams({
    cliente:company,fonte:source,de:performance.from,ate:performance.through,
  }) : "";
  return useWorkspaceQuery<WorkspaceResult>(query,"Não foi possível carregar o painel de Performance.");
}

export function PerformanceWorkspace({performance,company,selectCompany,dashboard,setup}:{
  performance:Performance;company:string;selectCompany:(id:string)=>void;
  dashboard:ReturnType<typeof usePerformanceDashboard>;setup:boolean;
}) {
  const period={from:performance.from,through:performance.through};
  const {accounts,sources,admin,readOnly}=performance;
  const data=dashboard.data;
  const [dialog,setDialog]=useState<Dialog>();
  const [followLink,setFollowLink]=useState(true);
  const [mode,setMode]=useState<"open"|"history">("open");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const params=typeof window==="undefined" ? undefined : new URLSearchParams(window.location.search);
  const pinned=followLink && params?.get("cliente")===company ? params.get("investigacao") : "";
  const active=dialog || (pinned ? {kind:"investigation" as const,id:pinned,revision:Number(params?.get("revisao"))||undefined} : undefined);
  const historical=useWorkspaceQuery<{versions:Entry<Investigation>[]}>(active?.revision && company && active.kind==="investigation"
    ? api+"?"+new URLSearchParams({cliente:company,investigacao:active.id,revisao:String(active.revision)}) : "","Não foi possível abrir a investigação.");
  const accountNames=new Map(accounts.map(row=>[row.id,row.name]));
  function open(value:Dialog){setFollowLink(false);setError("");setDialog(value);}
  function close(){setFollowLink(false);setError("");setDialog(undefined);}
  async function save(account:string,id:string,revision:number,change:Record<string,unknown>,command:string){
    if(busy)return false;
    setBusy(true);setError("");setNotice("");
    try{
      await writeWorkspace(api,{company:account,id,revision,change,command},"Não foi possível salvar em Performance.");
      dashboard.refresh();
      setNotice("Alteração salva em Performance.");
      return true;
    }catch(problem){
      setError(workspaceError(problem,"Não foi possível salvar em Performance.").message);
      return false;
    }finally{setBusy(false);}
  }
  async function startReport(id:string,week?:string){
    if(!id || !company)return;
    if(data?.reports.some(row=>row.id===id) || await save(company,id,0,{
      type:"reportCreate",range:period,...(week ? {week} : {}),
    },crypto.randomUUID()))open({kind:"report",id});
  }
  if(!data) return <section className="p12-card">
    {dashboard.loading && <p role="status">Carregando visão de Performance…</p>}
    <Message text={dashboard.error?.message} retry={dashboard.refresh}/>
  </section>;
  const requested=active?.revision ? historical.data?.versions.find(item=>item.revision===active.revision) : data.investigations.find(item=>item.id===active?.id);
  const signal=data.signals.find(row=>row.id===active?.id);
  const evidence=requested?.data.evidence || signal?.data;
  const decision=data.decisions.find(row=>row.investigation===active?.id);
  const indicator=data.indicators.find(row=>row.id===active?.id);
  const report=data.reports.find(row=>row.id===active?.id);
  const seen=new Set(data.investigations.map(row=>row.id));
  const investigations=data.investigations.filter(row=>mode==="history" || row.data.status==="Em investigação");
  const pending=data.signals.filter(row=>!seen.has(row.id) && ["Abaixo da meta","Desvio"].includes(row.data.status));
  const addIndicator=()=>open({kind:"indicator",id:""});
  const indicatorEditor=active?.kind==="indicator" && <IndicatorForm item={indicator} accounts={accounts} sources={sources} company={company}
    close={close} save={save} busy={busy} error={error}/>;
  if(setup)return <>
    <FirstSetup admin={admin} hasAccounts={!!accounts.length} connections={googleConnectionsHref(company)} open={addIndicator}/>
    {indicatorEditor}
  </>;
  return <div className="p12-workspace" id="visao-performance">
    {notice && <p className="p12-notice" role="status">{notice}</p>}
    {dashboard.error && <Message text={dashboard.error.message} retry={dashboard.refresh}/>}
    <Overview current={data.current} prior={data.prior} signals={data.signals} accounts={accounts} company={company} onSelect={selectCompany}/>
    <AccentSurface className="p12-card" tone="quiet" id="indicadores-performance">
      <header><div><h2><Target size={22}/>Indicadores e metas</h2><p className="p12-subtle">Leitura por cliente, fonte e período da meta.</p></div>
        {admin && !readOnly && accounts.length>0 && <button type="button" className="crm-secondary" onClick={addIndicator}><Plus size={17}/>Configurar indicador</button>}</header>
      {(data.signals.length>0 || data.indicators.length>0) ? <ul className="p12-records">
        {data.signals.map(({id,data:item})=><li key={id}><div><strong>{item.label}</strong><p>{accountNames.get(item.company)} · {periodLabel(item)}</p><p>{item.reason}</p></div>
          <div><span className="p12-badge" data-state={item.status}>{item.status}</span><p>{showNumber(item.value,item.unit)} {item.target!==null && "· meta "+showNumber(item.target,item.unit)}</p></div>
          {admin && !readOnly && data.indicators.some(row=>row.id===item.ruleId) && <button className="crm-secondary" type="button"
            onClick={()=>open({kind:"indicator",id:item.ruleId!})}>Editar</button>}</li>)}
        {data.indicators.filter(row=>!data.signals.some(signal=>signal.data.ruleId===row.id)).map(row=><li key={row.id}><div><strong>{row.data.name}</strong><p>{accountNames.get(row.company)} · {row.data.active ? "Fora do recorte" : "Pausado"}</p></div>
          {admin && !readOnly && <button className="crm-secondary" type="button" onClick={()=>open({kind:"indicator",id:row.id})}>Editar</button>}</li>)}
      </ul> : <p className="p12-subtle">Nenhum indicador configurado neste recorte.</p>}
    </AccentSurface>
    <AccentSurface className="p12-card" tone="quiet" id="investigacoes">
      <header><div><h2><Search size={22}/>Investigações</h2><p className="p12-subtle">Confira a evidência do alerta antes de registrar uma conclusão.</p></div>
        <div className="p12-tabs" aria-label="Filtrar investigações"><button type="button" aria-pressed={mode==="open"} onClick={()=>setMode("open")}>Em aberto</button>
          <button type="button" aria-pressed={mode==="history"} onClick={()=>setMode("history")}>Histórico</button></div></header>
      {historical.loading && <p role="status">Carregando revisão da investigação…</p>}
      <Message text={historical.error?.message} retry={historical.refresh}/>
      {investigations.length || (mode==="open" && pending.length) ? <ul className="p12-records">
        {mode==="open" && pending.map(({id,data:item})=><li key={id}><div><strong>{item.label}</strong><p>{accountNames.get(item.company)} · {periodLabel(item)}</p></div>
          <span className="p12-badge" data-state={item.status}>{item.status}</span>
          <button type="button" className="crm-secondary" onClick={()=>open({kind:"investigation",id})}>{readOnly ? "Ver evidência" : "Investigar"}<ArrowRight size={16}/></button></li>)}
        {investigations.map(row=>{
          const link=data.decisions.find(item=>item.investigation===row.id);
          return <li key={row.id}><div><strong>{row.data.evidence.label}</strong><p>{accountNames.get(row.company)} · {periodLabel(row.data.evidence)}</p></div>
            <span className="p12-badge" data-state={row.data.status}>{row.data.status}</span>
            <div className="p12-actions"><button type="button" className="crm-secondary" onClick={()=>open({kind:"investigation",id:row.id})}>Abrir</button>
              {link ? <a className="p12-text-link" href={decisionHref(row.company,link)}>Abrir decisão PICO</a> :
                !readOnly && row.data.status==="Resolvido" && <button type="button" className="crm-secondary" onClick={()=>open({kind:"decision",id:row.id})}>Propor decisão PICO</button>}</div></li>;
        })}
      </ul> : <p className="p12-subtle">{mode==="open" ? "Nenhum alerta para investigar neste recorte." : "Nenhuma investigação registrada."}</p>}
    </AccentSurface>
    <AccentSurface className="p12-card" tone="quiet" id="relatorios-performance">
      <header><div><h2><FileText size={22}/>Relatórios executivos</h2><p className="p12-subtle">Prepare, revise e exporte a versão aprovada em PDF.</p></div>
        {!!company && !readOnly && <button type="button" disabled={busy} className="crm-primary" onClick={()=>void startReport(data.reportId)}>
          <Plus size={17}/>{data.reports.some(row=>row.id===data.reportId) ? "Abrir relatório do período" : "Preparar relatório"}</button>}</header>
      {!company && accounts.length>0 && <label className="p12-report-client">Cliente para o relatório<select value="" onChange={event=>selectCompany(event.target.value)}>
        <option value="" disabled>Selecione o cliente</option>{accounts.map(row=><option value={row.id} key={row.id}>{row.name}</option>)}</select></label>}
      {active?.kind!=="report" && <Message text={error}/>}
      {data.reports.length>0 && <ul className="p12-records">{data.reports.map(row=><li key={row.id}>
        <div><strong>{row.data.text.title}</strong><p>{periodLabel(row.data.snapshot)} · v{row.revision}</p></div>
        <span className="p12-badge" data-state={row.data.status}>{row.data.status}</span>
        {company || readOnly ? <button className="crm-secondary" type="button" onClick={()=>open({kind:"report",id:row.id})}>Abrir<ArrowRight size={16}/></button> :
          <button className="crm-secondary" type="button" onClick={()=>selectCompany(row.company)}>Ver cliente<ArrowRight size={16}/></button>}</li>)}</ul>}
      {!!company && data.weeks.length>0 && <details className="p12-weeks"><summary><ClipboardList size={17}/>Partir de uma revisão semanal</summary>
        <ul className="p12-records">{data.weeks.map(week=><li key={week.week}><strong>Semana de {dateLabel(week.week)}</strong>
          <button type="button" className="crm-secondary" disabled={busy || !!readOnly} onClick={()=>void startReport(week.reportId,week.week)}>Abrir relatório</button></li>)}</ul></details>}
    </AccentSurface>
    {indicatorEditor}
    {active?.kind==="investigation" && evidence && <InvestigationForm id={active.id} item={requested} evidence={evidence} period={period}
      close={close} save={save} busy={busy} error={error} decision={decision} readOnly={readOnly || !!active.revision}
      propose={()=>open({kind:"decision",id:active.id})}/>}
    {active?.kind==="decision" && requested && <ProposeDecision item={requested} close={close} onDone={()=>{
      close();dashboard.refresh();setMode("history");setNotice("Proposta registrada na Carteira.");
    }}/>}
    {active?.kind==="report" && report && <ReportEditor item={report} admin={admin} readOnly={!!readOnly} close={close} save={save} busy={busy} error={error}/>}
    {active?.kind==="report" && !report && dashboard.loading && <p role="status">Preparando relatório…</p>}
    <span className="p12-attribution"><Activity size={15}/>Valores comerciais do CRM. Métricas de mídia por fonte.</span>
  </div>;
}
