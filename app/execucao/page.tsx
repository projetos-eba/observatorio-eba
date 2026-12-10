"use client";

import { useEffect,useRef,useState,useSyncExternalStore,type FormEvent } from "react";
import { ArrowRight,ClipboardList,Clock3,Columns3,Folder,List,Plus,Settings2,SlidersHorizontal } from "lucide-react";
import { ContextPanel } from "../projetos/context-panel";
import { AccentSurface } from "../workspace/accent-surface";
import { dateLabel,today } from "../crm/model";
import { monday } from "../carteira/model";
import { accessDenied,workspaceError,writeWorkspace,type WorkspaceRequestError } from "../workspace/http";
import { taskCapturedEvent } from "../workspace/capture";
import { useRecordOpened } from "../workspace/record-actions";
import { useWorkspaceQuery } from "../workspace/use-query";
import { WorkspaceShell } from "../workspace/shell";
import { taskStatuses,type Delivery,type Option,type Task } from "./model";
import { minutesLabel,type EffortRow,type P13Data,type RecordEntry,type Series } from "./p13-model";
import { BookingDialog,BudgetDialog,EffortDialog,PolicyDialog,PoolDialog,SeriesDialog,TaskDialog,formText,minutesFrom,type Write } from "./p13-forms";
import { CapacityView,executionTabs,FinanceView,OperationStats,RecurrencePanel,type ExecutionTab } from "./p13-views";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "./workspace.css";
import "./p13.css";

function Options({values,placeholder}:{values:Option[];placeholder?:string}){
  return <>{placeholder && <option value="">{placeholder}</option>}{values.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</>;
}
const decimal=(value:number|null)=>value===null ? "" : value/60;
const p13="/api/execucao/p13";

function TaskEditor({task,members,save,saving,close}:{task:Task;members:Option[];save:Write;saving:boolean;close:()=>void}){
  const initial=useRef<HTMLSelectElement>(null);
  useEffect(()=>{initial.current?.focus();},[]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    if(await save({action:"update",id:task.id,revision:task.revision,owner:formText(form,"owner"),status:formText(form,"status"),
      due:formText(form,"due"),estimate:minutesFrom(formText(form,"estimate")),actual:task.actual,
      details:{description:formText(form,"description"),priority:formText(form,"priority"),
        checklist:task.checklist?.map(item=>({...item,done:form.has("todo-"+item.id)}))||[]},
    }))close();
  }
  return <form className="p13-form p13-inline" onSubmit={submit} onKeyDown={event=>{if(event.key==="Escape"&&!saving)close();}}>
    <div className="p13-fields"><label>Responsável<select name="owner" defaultValue={task.owner} required ref={initial}><Options values={members}/></select></label>
      <label>Etapa<select name="status" defaultValue={task.status}>{taskStatuses.map(status=><option key={status}>{status}</option>)}</select></label>
      <label>Prazo<input name="due" type="date" defaultValue={task.due}/></label>
      <label>Prioridade<select name="priority" defaultValue={task.priority||"Média"}><option>Baixa</option><option>Média</option><option>Alta</option></select></label></div>
    <label>Estimativa (horas)<input name="estimate" type="number" min={0} max={1666} step=".01" defaultValue={decimal(task.estimate)}/></label>
    <label>Descrição<textarea name="description" maxLength={6000} defaultValue={task.description}/></label>
    {!!task.checklist?.length && <fieldset><legend>Checklist</legend>{task.checklist.map(item=><label className="p13-check" key={item.id}>
      <input type="checkbox" name={"todo-"+item.id} defaultChecked={item.done}/>{item.text}</label>)}</fieldset>}
    <div className="p13-actions"><button className="crm-primary" disabled={saving}>Salvar tarefa</button>
      <button className="crm-secondary" type="button" onClick={close}>Fechar</button></div>
  </form>;
}

type Modal={kind:"task"|"effort"|"booking"|"series"|"budget"|"pool"|"policy";task?:string;effort?:EffortRow;series?:RecordEntry<Series>};
const ranges=[["","Todas as tarefas"],["hoje","Hoje"],["semana","Esta semana"],["atrasadas","Atrasadas"],["bloqueadas","Bloqueadas"],["semPrazo","Sem prazo"]];

function initialState(search:string) {
  const params=new URLSearchParams(search);
  return {client:params.get("cliente")||"",project:params.get("projeto")||"",owner:params.get("responsavel")||"",
    overdue:params.get("vista")==="vencidas",task:params.get("tarefa")||"",create:params.get("nova")==="tarefa",
    tab:params.get("aba")==="capacidade" ? "Capacidade" : params.get("aba")==="rentabilidade" ? "Rentabilidade" : "Operação"} as const;
}

function subscribeToLocation(read:()=>void){
  window.addEventListener("popstate",read);
  return ()=>window.removeEventListener("popstate",read);
}

export default function DeliveryPage(){
  const search=useSyncExternalStore(subscribeToLocation,()=>window.location.search,()=>null);
  return search===null ? <WorkspaceShell current="/execucao" title="Execução">
    <p role="status">Carregando execução…</p>
  </WorkspaceShell> : <DeliveryScreen key={search} search={search}/>;
}

function DeliveryScreen({search}:{search:string}){
  const [start]=useState(()=>initialState(search));
  const [tab,setTab]=useState<ExecutionTab>(start.tab);
  const [client,setClient]=useState(start.client);
  const [project,setProject]=useState(start.project);
  const [owner,setOwner]=useState(start.owner);
  const [month,setMonth]=useState(()=>today().slice(0,7));
  const [week,setWeek]=useState(()=>monday(today()));
  const [weeks,setWeeks]=useState("1");
  const [range,setRange]=useState("");
  const [board,setBoard]=useState(true);
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState("");
  const [selected,select]=useState("");
  const [modal,setModal]=useState<Modal|undefined>(()=>start.create ? {kind:"task"} : undefined);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState<WorkspaceRequestError>();
  const [notice,setNotice]=useState("");
  const [syncing,setSyncing]=useState(false);
  const [seriesGeneration,setSeriesGeneration]=useState(0);
  const syncedGeneration=useRef(-1);
  const returnTo=useRef("");
  const filter={...(client ? {cliente:client}:{}),...(project ? {projeto:project}:{}),...(owner?{responsavel:owner}:{})};
  const baseUrl="/api/execucao?"+new URLSearchParams({...filter,mes:month,pagina:String(page),
    ...(range?{recorte:range}:{}),...(start.overdue ? {vista:"vencidas"}:{}),...(start.task?{tarefa:start.task}:{})});
  const base=useWorkspaceQuery<Delivery>(baseUrl,"Execução indisponível.");
  const delivery=accessDenied(error) ? undefined : base.data;
  const extended=useWorkspaceQuery<P13Data>(delivery && !delivery.readOnly ? p13+"?"+new URLSearchParams({
    ...filter,semana:week,semanas:weeks,mes:month,...(tab==="Rentabilidade"?{financeiro:"1",...(revision?{revisao:revision}:{})}:{}),
  }) : "","Não foi possível carregar os dados de Execução.");
  const details=extended.data;
  const loadError=error||base.error||extended.error;
  const accountOptions=base.previous?.accounts || [];
  const memberOptions=base.previous?.members || [];
  const account=new Map(accountOptions.map(row=>[row.id,row.name]));
  const member=new Map(memberOptions.map(row=>[row.id,row.name]));
  const opened=start.task && delivery?.tasks.some(row=>row.id===start.task);
  useRecordOpened(opened ? {kind:"task",scope:"",id:start.task} : undefined);
  useEffect(()=>{
    if(opened)document.getElementById("tarefa-"+start.task)?.focus();
  },[opened,start.task]);
  useEffect(()=>{
    const refresh=base.refresh;
    window.addEventListener(taskCapturedEvent,refresh);
    return ()=>window.removeEventListener(taskCapturedEvent,refresh);
  },[base.refresh]);
  useEffect(()=>{
    if(!details?.pendingSync || syncedGeneration.current===seriesGeneration)return;
    syncedGeneration.current=seriesGeneration;
    const refresh=base.refresh,extend=extended.refresh;
    void writeWorkspace(p13,{action:"sync"},"Não foi possível atualizar as recorrências.").then(()=>{refresh();extend();}).catch(()=>{});
  },[details?.pendingSync,seriesGeneration,base.refresh,extended.refresh]);

  async function save(body:Record<string,unknown>,path=p13){
    if(saving || delivery?.readOnly)return false;
    setSaving(true);setError(undefined);setNotice("");
    try{
      await writeWorkspace(path,body,"Não foi possível salvar em Execução.");
      if(body.action==="series")setSeriesGeneration(value=>value+1);
      setNotice("Alteração salva.");
      base.refresh();extended.refresh();
      return true;
    }catch(problem){setError(workspaceError(problem,"Não foi possível salvar em Execução."));return false;}
    finally{setSaving(false);}
  }
  async function sync(){
    setSyncing(true);setError(undefined);
    try{
      const result=await writeWorkspace<{count:number;more:boolean}>(p13,{action:"sync"},"Não foi possível atualizar as recorrências.");
      setNotice(result.count ? result.count+" tarefas recorrentes geradas." : "Recorrências conferidas.");
      base.refresh();extended.refresh();
    }catch(problem){setError(workspaceError(problem,"Não foi possível atualizar as recorrências."));}
    finally{setSyncing(false);}
  }
  function open(value:Modal){setError(undefined);setModal(value);}
  function close(){setModal(undefined);setError(undefined);}
  function resetQueue(){setPage(1);select("");setError(undefined);}
  function closeEditor(id:string){returnTo.current=id;select("");setError(undefined);}
  const context={company:client,project};
  const props={busy:saving,error:modal ? error?.message||"" : "",close,write:save};
  const shared=details ? {...props,data:details,accounts:accountOptions,members:memberOptions,context} : undefined;
  const tasks=delivery?.tasks || [];
  const canWork=!!details && !delivery?.readOnly;
  const isOperation=tab==="Operação" || !!start.task || !!delivery?.readOnly;
  function row(task:Task,listing=false){
    const activeProject=details?.projects.find(row=>row.id===task.project);
    const allowed=activeProject ? memberOptions.filter(row=>activeProject.members.includes(row.id)) :
      task.company ? memberOptions : memberOptions.filter(row=>row.id===task.owner);
    return <article key={task.id} id={"tarefa-"+task.id} tabIndex={start.task===task.id ? -1 : undefined}
      className={"p13-task"+(listing ? " p13-task-list-item":"")}>
      <div className="p13-task-context"><span>{task.projectTitle||account.get(task.company)||"Pessoal"}</span>
        {task.priority && <span className="p13-badge" data-state={task.priority==="Alta" ? "attention" : "neutral"}>{task.priority}</span>}
      </div>
      <h3>{task.title}</h3>
      <p>{member.get(task.owner)}{task.due && <> · <time dateTime={task.due}>{dateLabel(task.due)}</time></>}{task.estimate!==null && " · "+minutesLabel(task.estimate)}</p>
      {listing && <span className="p13-badge">{task.status}</span>}
      <div className="p13-task-links">
        {task.project && <a className="p13-link" href={"/projetos?"+new URLSearchParams({id:task.project})}><Folder size={15}/>Projeto</a>}
        {task.minute && <a className="p13-link" href={"/carteira?"+new URLSearchParams({vista:"atas",ata:task.minute})}>Ata</a>}
        {task.decision && <a className="p13-link" href={"/carteira?"+new URLSearchParams({vista:"contas",conta:task.company,aba:"plano"})+"#decisao-"+task.decision}>Decisão</a>}
        {task.deal && <a className="p13-link" href={"/crm?"+new URLSearchParams({ficha:task.deal,vista:"contas"})}>Passagem</a>}
      </div>
      {!delivery?.readOnly && (selected===task.id ?
        <TaskEditor key={task.revision} task={task} members={allowed} saving={saving} close={()=>closeEditor(task.id)} save={body=>save(body,"/api/execucao")}/> :
        <div className="p13-task-actions">
          <button className="crm-secondary" type="button" onClick={()=>select(task.id)} ref={button=>{
            if(button && !base.loading && returnTo.current===task.id){returnTo.current="";button.focus();}
          }}>Editar</button>
          <button className="p13-icon-button" type="button" aria-label={"Registrar esforço em "+task.title} title="Registrar esforço"
            disabled={!canWork} onClick={()=>open({kind:"effort",task:task.id})}><Clock3 size={19}/></button>
          {start.task===task.id && <button className="crm-secondary" type="button" disabled={!canWork} onClick={()=>open({kind:"booking",task:task.id})}>Reservar horas</button>}
        </div>)}
      {start.task===task.id && !delivery?.readOnly && <ContextPanel record={{kind:"task",id:task.id,scope:""}}/>}
    </article>;
  }
  return <WorkspaceShell current="/execucao" title="Execução">
    <div className="p13">
      <AccentSurface variant="wave" className="p13-hero">
        <div><div className="p13-heading"><span className="p13-icon"><ClipboardList size={26}/></span><h1>Execução</h1></div>
          <p>Organize entregas, acompanhe a carga da equipe e entenda o resultado de cada conta.</p></div>
        {isOperation && !delivery?.readOnly && <button type="button" className="crm-primary" disabled={!canWork} onClick={()=>open({kind:"task"})}><Plus size={19}/>Nova tarefa</button>}
      </AccentSurface>
      {(start.task||start.overdue) && <a className="p13-link" href="/execucao">Ver fila completa <ArrowRight size={16}/></a>}
      {delivery?.readOnly && <p role="status">Cliente na Lixeira · execução em modo de leitura.</p>}
      {!start.task && !delivery?.readOnly && <nav aria-label="Visões de Execução" className="p13-tabs">
        {executionTabs.map(name=><button type="button" aria-pressed={name===tab} key={name} onClick={()=>{setTab(name);resetQueue();}}>{name}</button>)}
      </nav>}
      {loadError && !modal && <p role="alert" className="crm-error">{loadError.message}{" "}
        {loadError.status===401 ? <a href="/signin-with-chatgpt?return_to=%2Fexecucao">Entrar</a> :
          <button type="button" onClick={()=>{setError(undefined);base.refresh();extended.refresh();}}>Tentar novamente</button>}</p>}
      {notice && <p className="p13-notice" role="status">{notice}</p>}
      {!start.task && <>
        <button type="button" className="crm-secondary p13-filters-toggle" aria-expanded={filtersOpen}
          aria-controls="p13-filters" onClick={()=>setFiltersOpen(value=>!value)}>
          <SlidersHorizontal size={16}/>Filtros{(client||project||owner||range) && " ativos"}
        </button>
        <div id="p13-filters" className="p13-toolbar" aria-label="Filtros de Execução" data-expanded={filtersOpen}>
        <label>Cliente<select value={client} onChange={e=>{setClient(e.target.value);setProject("");resetQueue();}}><Options values={accountOptions} placeholder="Todos os clientes"/></select></label>
        <label>Projeto<select value={project} onChange={e=>{setProject(e.target.value);resetQueue();}}><Options
          values={(extended.previous?.projects || []).filter(row=>!client||row.company===client)} placeholder="Todos os projetos"/></select></label>
        {tab!=="Rentabilidade" && <label>Responsável<select value={owner} onChange={e=>{setOwner(e.target.value);resetQueue();}}><Options values={memberOptions} placeholder="Toda a equipe"/></select></label>}
        {isOperation && <label>Recorte<select value={range} onChange={e=>{setRange(e.target.value);resetQueue();}}>
          {ranges.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>}
        {tab==="Capacidade" && <><label>Semana inicial<input type="date" value={week} onChange={e=>{if(e.target.value)setWeek(monday(e.target.value));}}/></label>
          <label>Intervalo<select value={weeks} onChange={e=>setWeeks(e.target.value)}><option value="1">1 semana</option><option value="2">2 semanas</option>
            <option value="4">4 semanas</option><option value="12">12 semanas</option></select></label></>}
        {tab==="Rentabilidade" && <label>Mês<input type="month" value={month} onChange={e=>{if(e.target.value){setMonth(e.target.value);setRevision("");}}}/></label>}
      </div></>}
      {(base.loading&&!delivery||extended.loading&&!details&&tab!=="Operação") && <p role="status">Carregando execução…</p>}
      {delivery && isOperation && <>
        {!start.task && <OperationStats tasks={tasks} totals={delivery.stats} day={delivery.today} select={key=>{setRange(key);resetQueue();}}/>}
        <AccentSurface tone="quiet" className="delivery-panel p13-section">
          <header><div><h2>{start.task ? "Tarefa" : "Fila de trabalho"}</h2>
            {!start.task && <p>{delivery.total} {delivery.total===1 ? "tarefa no recorte" : "tarefas no recorte"}</p>}</div>
            {!start.task && <div className="p13-actions">
              {details?.pendingSync && <button type="button" className="crm-secondary" disabled={syncing} onClick={()=>void sync()}>Atualizar recorrências</button>}
              <span className="p13-segments" aria-label="Visualização das tarefas">
                <button type="button" aria-pressed={board} onClick={()=>setBoard(true)}><Columns3 size={17}/>Quadro</button>
                <button type="button" aria-pressed={!board} onClick={()=>setBoard(false)}><List size={17}/>Lista</button>
              </span></div>}</header>
          {tasks.length===0 ? <p className="p13-empty-state">Nenhuma tarefa neste recorte. Ajuste os filtros ou crie uma tarefa.</p> :
            board && !start.task ? <div className="p13-board" aria-label="Quadro de tarefas">
              {taskStatuses.map((status,i)=><section key={status} className="p13-column" data-column={i}><h3><span/>{status}
                <small>{tasks.filter(task=>task.status===status).length}</small></h3>
                {tasks.filter(task=>task.status===status).map(task=>row(task))}
                {!tasks.some(task=>task.status===status)&&<p className="p13-empty-state">Sem tarefas.</p>}
              </section>)}</div> : <div className="p13-task-list">{tasks.map(task=>row(task,true))}</div>}
          {delivery.total>48 && <div className="p13-actions"><button type="button" className="crm-secondary" disabled={page===1||base.loading} onClick={()=>setPage(p=>p-1)}>Anterior</button>
            <span>Página {page} de {Math.ceil(delivery.total/48)}</span>
            <button type="button" className="crm-secondary" disabled={page*48>=delivery.total||base.loading} onClick={()=>setPage(p=>p+1)}>Próxima</button></div>}
        </AccentSurface>
        {details && !start.task && <RecurrencePanel data={details} members={memberOptions} accounts={accountOptions}
          busy={saving} open={series=>open({kind:"series",series})} toggle={item=>{
            const {effective: _effective,...values}=item.data;void _effective;
            void save({action:"series",id:item.id,revision:item.revision,command:crypto.randomUUID(),context:{company:item.company,project:item.project},
              ...values,active:!item.data.active});
          }}/>}
      </>}
      {!isOperation && details && tab==="Capacidade" && <CapacityView data={details} project={project} busy={saving}
        error={modal ? "" : error?.message||""} saveLegacy={body=>save(body,"/api/execucao")}
        newEffort={()=>open({kind:"effort"})} newBooking={()=>open({kind:"booking"})}
        changePolicy={()=>open({kind:"policy"})} editEffort={effort=>open({kind:"effort",effort})}/>}
      {!isOperation && details && tab==="Rentabilidade" && <FinanceView data={details} company={client} project={project} revision={revision}
        setRevision={setRevision} openBudget={()=>open({kind:"budget"})} openPool={()=>open({kind:"pool"})}
        write={save} busy={saving} error={modal ? "" : error?.message||""}/>}
      {tab==="Capacidade" && details?.admin && weeks!=="1" && <button type="button" className="p13-link p13-settings" onClick={()=>open({kind:"policy"})}><Settings2 size={16}/>Configurar limites</button>}
      {shared && modal?.kind==="task" && <TaskDialog {...shared}/>}
      {shared && modal?.kind==="series" && <SeriesDialog {...shared} item={modal.series}/>}
      {details && modal?.kind==="effort" && <EffortDialog {...props} data={details} initialTask={modal.task} item={modal.effort}/>}
      {details && modal?.kind==="booking" && <BookingDialog {...props} data={details} initialTask={modal.task}/>}
      {details && modal?.kind==="policy" && <PolicyDialog {...props} data={details}/>}
      {shared && modal?.kind==="budget" && <BudgetDialog {...shared}/>}
      {details && modal?.kind==="pool" && <PoolDialog {...props} data={details} accounts={accountOptions}/>}
    </div>
  </WorkspaceShell>;
}
