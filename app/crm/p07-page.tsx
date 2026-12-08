"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, CircleCheck, Filter, History, ListChecks, RefreshCw, Search, Send, ShieldCheck, Target, Users, X } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { dateLabel, money, today, type State } from "./model";
import { Reactivation as LegacyReport } from "./reactivation";
import { channels, priorities, reasons, reactivationUrl, statuses, type ReactivationAgendaItem, type ReactivationDetail, type ReactivationRow } from "./p07-model";
import { p07Request, SequenceWizard, type DraftRecord } from "./p07-form";
import { ReactivationDrawer } from "./p07-drawer";
import type { ReactivationSeed } from "./p06-wizard";
import "./p07.css";

const tabs = [
  {id:"ready",label:"Lista priorizada",icon:ListChecks},
  {id:"running",label:"Em reativação",icon:Send},
  {id:"recovered",label:"Reativados",icon:CircleCheck},
  {id:"closed",label:"Descartados",icon:X},
  {id:"review",label:"A revisar",icon:ShieldCheck},
  {id:"history",label:"Histórico",icon:History},
] as const;
type Tab = typeof tabs[number]["id"];
type List = { rows: ReactivationRow[]; counts: {bucket: Tab; total: number; high: number}[]; drafts: {id:string;title:string}[]; next:boolean };
const blankFilters = { busca:"", prioridade:"", motivo:"", responsavel:"" };
const validTab = (value: string | null): Tab => tabs.find(({id})=>id===value)?.id??"ready";
type DrawerSelection = { company:string; run?:string; mode:"profile"|"contact" };

function setLocation(params: Record<string,string>) {
  const url=new URL(location.href);
  for(const [key,value] of Object.entries(params)) {
    if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);
  }
  history.replaceState(null,"",url);
}

export function ReactivationWorkspace({ state, revision, open, create }: {
  state:State; revision:string; open:(id:string,event?:string)=>void; create:(seed:ReactivationSeed)=>void;
}) {
  const [tab,setTab]=useState<Tab>("ready");
  const [filters,setFilters]=useState(blankFilters);
  const [page,setPage]=useState(1);
  const [data,setData]=useState<List>();
  const [loading,setLoading]=useState(true);
  const [issue,setIssue]=useState("");
  const [refresh,reload]=useState(0);
  const [selection,setSelection]=useState<string[]>([]);
  const [drawer,setDrawer]=useState<DrawerSelection>();
  const [detail,setDetail]=useState<ReactivationDetail>();
  const [wizard,setWizard]=useState<{ selection:string[]; saved?:DraftRecord }>();
  const [checking,setChecking]=useState(false);
  const [checkIssue,setCheckIssue]=useState("");

  useEffect(()=>{
    const current=new URLSearchParams(location.search);
    const id=current.get("contaReativacao");
    queueMicrotask(()=>{
      setTab(validTab(current.get("grupoReativacao")));
      if(id) setDrawer({company:id,run:current.get("sequencia")||undefined,mode:"contact"});
    });
  },[]);
  useEffect(()=>{
    const abort=new AbortController();
    if(tab==="history")return;
    queueMicrotask(()=>{
      if(abort.signal.aborted)return;
      setLoading(true);setIssue("");
      p07Request<List>({grupo:tab,pagina:String(page),...filters},abort.signal)
        .then((result)=>{if(!abort.signal.aborted)setData(result);},(failure:Error)=>{if(!abort.signal.aborted)setIssue(failure.message);})
        .finally(()=>{if(!abort.signal.aborted)setLoading(false);});
    });
    return ()=>abort.abort();
  },[tab,page,filters,refresh,revision]);

  const loadDetail=useCallback(async (target:DrawerSelection,signal?:AbortSignal)=>{
    const record=await p07Request<ReactivationDetail>({conta:target.company,...(target.run?{sequencia:target.run}:{})},signal);
    if(!signal?.aborted)setDetail(record);
  },[]);
  useEffect(()=>{
    if(!drawer)return;
    const abort=new AbortController();
    queueMicrotask(()=>{if(!abort.signal.aborted)void loadDetail(drawer,abort.signal).catch((failure:Error)=>{if(!abort.signal.aborted)setIssue(failure.message);});});
    return ()=>abort.abort();
  },[drawer,loadDetail]);

  function show(target:DrawerSelection) {
    setDetail(undefined);setIssue("");setDrawer(target);
    setLocation({contaReativacao:target.company,sequencia:target.run??""});
  }
  function close() {
    setDrawer(undefined);setDetail(undefined);
    setLocation({contaReativacao:"",sequencia:""});
  }
  function switchTab(next:Tab) {
    setTab(next);setSelection([]);setPage(1);
    setLocation({grupoReativacao:next==="ready"?"":next});
  }
  function changeFilter(field:keyof typeof filters,value:string) {
    setFilters({...filters,[field]:value});setPage(1);setSelection([]);
  }
  async function prepare(ids:string[]) {
    if(!ids.length||checking)return;
    setChecking(true);setCheckIssue("");
    try {
      const details=await Promise.all(ids.map((company)=>p07Request<ReactivationDetail>({conta:company})));
      const ready=details.filter(({row})=>row.eligible && row.bucket!=="running");
      if(ready.length!==ids.length) throw Error("A seleção mudou. Atualize a lista e revise a elegibilidade das contas.");
      setWizard({selection:ready.map(({row})=>row.id), saved:undefined});
      setAvailable(ready.map(({row,profile})=>({id:row.id,name:row.name,channels:profile?.channels??[]})));
    }catch (problem){setCheckIssue(problem instanceof Error?problem.message:"Não foi possível preparar a seleção.");}
    finally{setChecking(false);}
  }
  const [available,setAvailable]=useState<{id:string;name:string;channels:(typeof channels)[number][]}[]>([]);
  async function resumeDraft(id:string) {
    if(checking)return;
    setChecking(true);setCheckIssue("");
    try{
      const saved=await p07Request<DraftRecord>({rascunho:id});
      const items=await Promise.all(saved.draft.companies.map(company=>p07Request<ReactivationDetail>({conta:company})));
      setAvailable(items.map(({row,profile})=>({id:row.id,name:row.name,channels:row.eligible?profile?.channels??[]:[]})));
      setWizard({selection:saved.draft.companies,saved});
    }catch(problem){setCheckIssue(problem instanceof Error?problem.message:"Não foi possível reabrir o rascunho.");}
    finally{setChecking(false);}
  }
  const count=(id:Tab)=>data?.counts.find(x=>x.bucket===id)?.total??0;
  const total=data?.counts.reduce((sum,{total})=>sum+total,0);
  const stats=[
    {label:"Ex-clientes mapeados",value:total,icon:Users},
    {label:"Prioridade alta",value:data?.counts.find(x=>x.bucket==="ready")?.high??0,icon:Target},
    {label:"Em reativação",value:count("running"),icon:RefreshCw},
    {label:"Interesse recuperado",value:count("recovered"),icon:CircleCheck},
  ];
  const rowText={ready:"Nenhuma conta elegível para iniciar.",review:"Nenhuma conta aguarda revisão.",running:"Nenhuma sequência em andamento.",
    recovered:"Nenhuma conta com interesse recuperado.",closed:"Nenhuma sequência encerrada ou conta descartada.",history:""};
  return <div className="p07-workspace">
    <AccentSurface tone="quiet" className="p07-hero">
      <div className="p07-hero-mark"><RefreshCw size={32} /></div>
      <div><p className="eyebrow">Comercial / Reativação</p><h1>Reativação de ex-clientes</h1>
        <p>Retome relacionamentos e acompanhe cada abordagem.</p></div>
      {!!data?.drafts.length&&<details className="p07-drafts p06-disclosure" data-eba-surface="standard"><summary>Rascunhos ({data.drafts.length})</summary>
        <ul>{data.drafts.map(item=><li key={item.id}><button type="button" className="operation-action" disabled={checking} onClick={()=>void resumeDraft(item.id)}>
          {item.title||"Sequência sem título"} <ArrowRight size={15} /></button></li>)}</ul>
      </details>}
    </AccentSurface>
    <div className="p06-metrics" aria-label="Resumo da reativação">
      {stats.map(({icon:Icon,label,value})=><article key={label} className="p06-panel p06-metric p07-stat" data-eba-surface="soft-light">
        <Icon aria-hidden="true" /><div><strong>{data?value:"—"}</strong><span>{label}</span></div>
      </article>)}
    </div>
    <div className="p07-tabs" role="group" aria-label="Visões de reativação">
      {tabs.map(({id,label,icon:Icon})=><button type="button" aria-pressed={tab===id} key={id} onClick={()=>switchTab(id)}>
        <Icon size={18} aria-hidden="true" />{label}{id==="review"&&count(id)>0&&<span>{count(id)}</span>}</button>)}
    </div>
    {tab==="history"?<LegacyReport revision={revision} open={open}/>:
      <>
        <section className="p07-filters p06-panel" data-eba-surface="soft-light" aria-label="Filtros de reativação">
          <label><span>Prioridade</span><select value={filters.prioridade} onChange={e=>changeFilter("prioridade",e.target.value)}>
            <option value="">Todas</option>{priorities.map(item=><option key={item}>{item}</option>)}</select></label>
          <label><span>Motivo</span><select value={filters.motivo} onChange={e=>changeFilter("motivo",e.target.value)}>
            <option value="">Todos</option>{reasons.map(item=><option key={item}>{item}</option>)}</select></label>
          <label><span>Responsável</span><select value={filters.responsavel} onChange={e=>changeFilter("responsavel",e.target.value)}>
            <option value="">Todos</option>{state.members.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label className="p07-search"><span>Busca</span><span><Search size={17} /><input type="search" aria-label="Buscar ex-cliente ou serviço"
            placeholder="Ex-cliente ou serviço" value={filters.busca} onChange={e=>changeFilter("busca",e.target.value)}/></span></label>
        </section>
        {issue&&<p className="crm-error" role="alert">{issue} <button type="button" className="operation-action" onClick={()=>reload(refresh+1)}>Tentar novamente</button></p>}
        {loading&&<p role="status">Carregando reativação…</p>}
        {!loading && !issue && (data?.rows.length?
          <div className="p07-list-wrap" data-eba-surface="standard">
            <table className="p07-table"><thead><tr>
              {tab==="ready"&&<th scope="col"><span className="sr-only">Selecionar</span></th>}
              <th scope="col">Ex-cliente</th><th scope="col">Última interação</th><th scope="col">Motivo da inatividade</th>
              <th scope="col">Prioridade e contexto</th><th scope="col">Ação</th>
            </tr></thead><tbody>{data.rows.map(row=><tr key={row.id}>
              {tab==="ready"&&<td className="p07-select-cell"><input type="checkbox" aria-label={"Selecionar "+row.name} checked={selection.includes(row.id)}
                disabled={!selection.includes(row.id)&&selection.length>=20} onChange={(e)=>setSelection(e.target.checked?[...selection,row.id]:selection.filter(id=>id!==row.id))} /></td>}
              <th scope="row"><div className="p07-person"><span>{row.name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase()}</span>
                <div><strong>{row.name}</strong><small>{row.service}</small></div></div></th>
              <td><span className="p07-cell-label">Última interação</span>{row.lastContact?dateLabel(row.lastContact):"Sem registro"}</td>
              <td><span className="p07-cell-label">Motivo</span><span className="p07-reason">{row.reason||"A confirmar"}</span></td>
              <td><span className="p07-cell-label">Prioridade e contexto</span>{row.priority&&<span className="p07-priority" data-priority={row.priority}>{row.priority}</span>}
                {row.due?<small>Retorno · {dateLabel(row.due)}</small>:row.historicalValue!==null&&<small>{money(row.historicalValue)} no histórico</small>}
                {row.status&&<small>{statuses[row.status]}{row.ownerName?" · "+row.ownerName:""}</small>}</td>
              <td><div className="p07-row-actions">
                {(tab==="ready"||tab==="closed"&&row.eligible)&&<button className="crm-primary" type="button" disabled={checking} onClick={()=>void prepare([row.id])}>Iniciar reativação</button>}
                {tab!=="ready" && row.run && <button type="button" className="crm-secondary" onClick={()=>show({company:row.id,run:row.run!,mode:"contact"})}>
                  {tab==="running"?"Abrir sequência":tab==="recovered"?"Continuar no CRM":"Ver histórico"}</button>}
                <button type="button" className={tab==="review"?"crm-primary":"operation-action"} onClick={()=>show({company:row.id,mode:"profile"})}>{tab==="review"?"Revisar elegibilidade":"Elegibilidade"}</button>
              </div></td>
            </tr>)}</tbody></table>
          </div>:<section className="p06-panel p07-empty" data-eba-surface="soft-light">
            <Filter size={28} /><div><h2>{rowText[tab]}</h2><p>{Object.values(filters).some(Boolean)?"Ajuste os filtros para ampliar a busca.":tab==="ready"?"Revise contas com histórico de atendimento para confirmar se podem voltar à fila.":"Os registros aparecerão aqui à medida que a equipe usar a reativação."}</p></div>
            {Object.values(filters).some(Boolean)?<button className="crm-secondary" type="button" onClick={()=>{setFilters(blankFilters);setPage(1);}}>Limpar filtros</button>:
              tab==="ready"&&<button className="crm-secondary" type="button" onClick={()=>switchTab("review")}>Ver contas a revisar <ArrowRight size={16}/></button>}
          </section>)}
        {!loading&&!!data?.rows.length&&(page>1||data.next)&&<nav className="p07-pagination" aria-label="Paginação de reativação">
          <button type="button" className="crm-secondary" disabled={page<=1} onClick={()=>setPage(page-1)}><ArrowLeft size={15}/> Anterior</button>
          <span>Página {page}</span><button type="button" className="crm-secondary" disabled={!data.next} onClick={()=>setPage(page+1)}>Próxima <ArrowRight size={15}/></button>
        </nav>}
        {tab==="ready"&&!!data?.rows.length&&<section className="p06-panel p07-batch" data-eba-surface="soft-light">
          <div><h3><Target /> Próximos passos</h3><p>{selection.length?selection.length+" de até 20 contas selecionadas":"Selecione contas para iniciar uma sequência em lote."}</p></div>
          <button className="crm-primary" type="button" onClick={()=>void prepare(selection)} disabled={!selection.length||checking}><Send size={17}/> Iniciar em lote <ArrowRight size={16}/></button>
        </section>}
      </>}
    {checkIssue&&<p role="alert" className="crm-error">{checkIssue}</p>}
    {drawer&&!detail&&!issue&&<p role="status">Abrindo ficha de reativação…</p>}
    {drawer&&issue&&!detail&&<button className="crm-secondary" type="button" onClick={()=>show(drawer)}>Reabrir ficha</button>}
    {drawer&&detail&&<ReactivationDrawer key={drawer.company+":"+drawer.mode+":"+detail.run?.revision} data={detail} mode={drawer.mode} close={close}
      refresh={async()=>{reload(x=>x+1);if(drawer.mode==="contact")await loadDetail(drawer);}}
      open={(id)=>{close();open(id);}} create={(seed)=>{close();create(seed);}} />}
    {wizard&&<SequenceWizard state={state} selection={wizard.selection} saved={wizard.saved} available={available}
      close={()=>setWizard(undefined)} refresh={()=>{reload(x=>x+1);setSelection([]);}} />}
  </div>;
}

export function useReactivationAgenda(day:string,mine:boolean,enabled:boolean,revision:string) {
  const [result,setResult]=useState<{items:ReactivationAgendaItem[];error:string}>({items:[],error:""});
  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    let controller:AbortController|undefined;
    const update=()=>{
      controller?.abort();
      const request=new AbortController();
      controller=request;
      p07Request<{items:ReactivationAgendaItem[]}>({dia:day,minha:mine?"1":"0"},request.signal)
        .then(data=>{if(active&&!request.signal.aborted)setResult({...data,error:""});},
          (failure:Error)=>{if(active&&!request.signal.aborted)setResult({items:[],error:failure.message});});
    };
    update();
    window.addEventListener("focus",update);
    const timer=window.setInterval(update,60000);
    return ()=>{active=false;controller?.abort();window.removeEventListener("focus",update);clearInterval(timer);};
  },[day,mine,enabled,revision]);
  return result;
}

export function ReactivationAgenda({ items,day,error }: { items:ReactivationAgendaItem[];day:string;error:string }) {
  if(error)return <p role="alert">{error}</p>;
  if(!items.length)return null;
  return <ul className="p07-agenda-list">
    {items.map(item=><li key={item.id}><CalendarDays size={17} aria-hidden="true"/>
      <a href={reactivationUrl+"&"+new URLSearchParams({grupoReativacao:"running",contaReativacao:item.company,sequencia:item.id})}>
        <b>{item.name}</b><small>{item.title} · {item.channel}</small></a>
      <small>{item.due<day?"Vencido · "+dateLabel(item.due):"No dia"}</small>
    </li>)}
  </ul>;
}

export function ReactivationLinks({deal}: {deal:string}) {
  const [items,setItems]=useState<{id:string;company:string;name:string;updated:string}[]>([]);
  useEffect(()=>{
    const abort=new AbortController();
    p07Request<{items:typeof items}>({oportunidade:deal},abort.signal)
      .then(result=>{if(!abort.signal.aborted)setItems(result.items);}).catch(()=>{});
    return ()=>abort.abort();
  },[deal]);
  if(!items.length)return null;
  return <section className="p06-panel p07-links" data-eba-surface="soft-light"><h3><History /> Histórico de reativação</h3>
    {items.map(item=><a key={item.id} className="operation-action"
      href={reactivationUrl+"&"+new URLSearchParams({grupoReativacao:"recovered",contaReativacao:item.company,sequencia:item.id})}>
      Abrir sequência · {dateLabel(item.updated||today())} <ArrowRight size={16}/></a>)}</section>;
}
