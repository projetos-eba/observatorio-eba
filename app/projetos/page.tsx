"use client";

import { useDeferredValue, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, Check, ChevronDown, ClipboardList, FileText,
  FolderOpen, LayoutGrid, Layers3, Link2, List, Megaphone, Plus, Rocket, Search, Target, UsersRound, Video,
} from "lucide-react";
import { dateLabel } from "../crm/model";
import { AccentSurface } from "../workspace/accent-surface";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { RecordActions, useRecordOpened } from "../workspace/record-actions";
import { RecordFocusButton } from "../workspace/record-focus";
import { recordKey, recordLabels, type WorkspaceRecord } from "../workspace/records";
import { WorkspaceShell } from "../workspace/shell";
import { useWorkspaceQuery } from "../workspace/use-query";
import { ActionDialog, ContextPanel, ProjectDialog, type ActionKind } from "./context-panel";
import { categories, nextDelivery, percent, projectHref, projectRef, statuses, type ProjectCard, type ProjectDetail, type ProjectList, type ProjectStatus, type Template } from "./model";
import { ProjectWizard } from "./wizard";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "./projects.css";

const failure = "Não foi possível carregar os projetos.";
const timestamp = new Intl.DateTimeFormat("pt-BR",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"});
const categoryIcon = {Campanha:Rocket,Conteúdo:Megaphone,Planejamento:CalendarDays,Outro:Layers3};
const categoryTemplates = ["Campanha","Conteúdo","Planejamento"] as const;
const initialParams = ()=>new URLSearchParams(typeof window==="undefined" ? "" : window.location.search);
const initialFilters = () => {
  const params = new URLSearchParams(initialParams().get("retorno") ?? initialParams().toString());
  return {q:params.get("q") ?? "",status:params.get("status") ?? "Em andamento",cliente:params.get("cliente") ?? "",
    categoria:params.get("categoria") ?? "",vista:params.get("vista")==="lista" ? "lista" : "grade",pagina:params.get("pagina") ?? "1"};
};
const initials = (name:string)=>name.trim().split(/\s+/).slice(0,2).map(word=>word[0]?.toUpperCase()).join("");

function Badge({ status }: {status:ProjectStatus}) {
  return <span className="project-badge" data-status={status}>{status}</span>;
}
function Progress({ project, large=false }: {project:ProjectCard;large?:boolean}) {
  const value=percent(project.completed,project.total);
  return value===null ? <span className="project-muted">Sem entregas</span> :
    <div className={large ? "project-progress prominent" : "project-progress"}>
      {large && <strong>{value}%</strong>}
      <progress value={project.completed} max={project.total} aria-label="Entregas concluídas"/>
      {!large && <span>{value}%</span>}
    </div>;
}
function ProjectTile({project,returnQuery}:{project:ProjectCard;returnQuery:string}) {
  const Icon=categoryIcon[project.category];
  return <article className="project-card">
    <div className="project-card-top"><span className="project-icon"><Icon size={25} aria-hidden="true"/></span><Badge status={project.status}/></div>
    <div className="project-card-intro"><h2><a href={projectHref(project.id)+returnQuery}>{project.title}</a></h2>
      <p><FolderOpen size={16} aria-hidden="true"/>{project.companyName || (project.type==="interno" ? "Projeto interno" : "Cliente a definir")}</p>
    </div>
    <Progress project={project}/>
    <div className="project-card-meta">
      <p><span className="project-avatar" aria-hidden="true">{initials(project.ownerName)}</span><span>{project.ownerName}</span></p>
      <p><CalendarDays size={16} aria-hidden="true"/><span>{project.due ? dateLabel(project.due) : "Sem prazo"}</span></p>
    </div>
    <dl className="project-counts">
      <div><dt>Notas</dt><dd><FileText size={16} aria-hidden="true"/>{project.counts.note}</dd></div>
      <div><dt>Tarefas</dt><dd><ClipboardList size={16} aria-hidden="true"/>{project.counts.task}</dd></div>
      <div><dt>Materiais</dt><dd><BookOpen size={16} aria-hidden="true"/>{project.counts.material}</dd></div>
    </dl>
  </article>;
}
function Panel({title,icon,action,children,id}:{title:string;icon?:ReactNode;action?:ReactNode;children:ReactNode;id?:string}) {
  return <section className="project-panel" id={id}>
    <header><h2>{icon}{title}</h2>{action}</header>
    {children}
  </section>;
}
function Records({items,empty,limit=4}:{items:WorkspaceRecord[];empty:string;limit?:number}) {
  const [expanded,setExpanded]=useState(false);
  const render=(item:WorkspaceRecord)=><li key={recordKey(item)}><a href={item.href}>
    <span>{item.title}<small>{item.subtype || recordLabels[item.kind]}</small></span><ArrowUpRight size={15} aria-hidden="true"/>
  </a></li>;
  return items.length ? <>
    <ul className="project-records">{items.slice(0,limit).map(render)}</ul>
    {items.length>limit && <details open={expanded} onToggle={event=>setExpanded(event.currentTarget.open)}>
      <summary>{expanded ? "Ver menos" : "Ver todos ("+items.length+")"}</summary>
      <ul className="project-records">{items.slice(limit).map(render)}</ul>
    </details>}
  </> : <p className="project-muted">{empty}</p>;
}

function ProjectWorkspace({project,returnHref,refresh,edit,focus,setFocus}:{
  project:ProjectDetail;returnHref:string;refresh:()=>void;edit:()=>void;focus:boolean;setFocus:(value:boolean)=>void;
}) {
  const [kind,setKind]=useState<ActionKind>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [nearContext,setNearContext]=useState(false);
  const [wide,setWide]=useState(false);
  useEffect(()=>{
    const layout=window.matchMedia("(min-width: 1120px)");
    const change=()=>{setWide(layout.matches);setNearContext(layout.matches);};
    change();layout.addEventListener("change",change);
    return ()=>layout.removeEventListener("change",change);
  },[]);
  const [statusNext,setStatusNext]=useState<ProjectStatus | "Restaurar">();
  const planId=initialParams().get("plano") ?? "";
  const Icon=categoryIcon[project.category];
  const active=project.status!=="Arquivado" && project.status!=="Rascunho";
  const ref=projectRef(project.id);
  useRecordOpened(active ? ref : undefined);
  const linked=project.records.filter(item=>item.linked).map(item=>item.item);
  const materials=linked.filter(item=>item.kind==="material" && item.subtype!=="Estudo" || item.kind==="file");
  const studies=linked.filter(item=>item.kind==="material" && item.subtype==="Estudo");
  const decisions=linked.filter(item=>item.kind==="decision");
  const contents=linked.filter(item=>item.kind==="piece");
  const tasks=linked.filter(item=>item.kind==="task");
  const plans=linked.filter(item=>item.kind==="plan" || item.kind==="pico");
  const milestones=project.document.deliveries;
  const pending = nextDelivery(milestones);
  const steps = [
    ...pending.map(item=>({title:item.title,due:item.due,href:item.task ? "/execucao?" + new URLSearchParams({tarefa:item.task}) : "#entrega-"+item.id,reason:"Entrega pendente"})),
    ...tasks.filter(task=>task.excerpt!=="Concluída" && !milestones.some(item=>item.task===task.id))
      .map(task=>({title:task.title,due:task.due ?? "",href:task.href,reason:"Tarefa pendente"})),
  ].sort((a,b)=>(a.due || "9999").localeCompare(b.due || "9999"));
  const next=steps[0];
  async function change(input:Record<string,unknown>,message:string) {
    if (busy) return;
    setBusy(true);setError("");setNotice("");
    try {
      await writeWorkspace("/api/projetos",{id:project.id,revision:project.revision,command:crypto.randomUUID(),...input},failure);
      setNotice(message);setStatusNext(undefined);refresh();
    } catch(problem) {setError(workspaceError(problem,failure).message);}
    finally {setBusy(false);}
  }
  const toggleDelivery = (delivery:string,done:boolean,task?:string|null)=>void change(
    {action:"delivery",delivery,done,task},"Entrega atualizada.");
  return <div className="projects-root project-detail" data-record-focus={focus} data-focus-record>
    <nav className="project-breadcrumb" aria-label="Localização"><a href={returnHref}><ArrowLeft size={17} aria-hidden="true"/> Projetos</a>
      <span aria-current="page">{project.title}</span></nav>
    <AccentSurface variant="wave" className="project-detail-hero">
      <div className="project-detail-heading">
        <div className="project-eyebrow"><FolderOpen size={16} aria-hidden="true"/> {project.category}</div>
        <div className="project-title-row"><h1>{project.title}</h1><Badge status={project.status}/></div>
        <div className="project-inline project-muted">
          {project.due && <span><CalendarDays size={17} aria-hidden="true"/> Entrega {dateLabel(project.due)}</span>}
          {project.companyHref && <a href={project.companyHref}><UsersRound size={17} aria-hidden="true"/> {project.companyName}</a>}
          {!project.companyHref && <span><UsersRound size={17} aria-hidden="true"/> Projeto interno</span>}
        </div>
        <div className="project-hero-actions">
          {active && <>
            <button className="crm-primary" type="button" onClick={()=>setKind("task")}><Plus size={18} aria-hidden="true"/> Nova tarefa</button>
            <button className="crm-secondary" type="button" onClick={()=>setKind("note")}><FileText size={17} aria-hidden="true"/> Adicionar nota</button>
          </>}
          {project.status==="Rascunho" && project.manageable && <button className="crm-primary" type="button" onClick={edit}>Retomar rascunho</button>}
          {project.status==="Arquivado" && project.manageable && <button className="crm-secondary" type="button"
            disabled={busy} onClick={()=>void change({action:"status",status:"Restaurar"},"Projeto restaurado.")}>Restaurar projeto</button>}
          <RecordFocusButton active={focus} onChange={setFocus}/>
        </div>
      </div>
      <div className="project-hero-art" aria-hidden="true"><span/><span/><span><Icon size={74} strokeWidth={1.45}/></span></div>
    </AccentSurface>
    {error && <p className="crm-error" role="alert">{error} <button type="button" className="crm-secondary" onClick={refresh}>Atualizar ficha</button></p>}
    {notice && <p role="status">{notice}</p>}
    <div className="project-tools">
      {active && <RecordActions item={ref} href={projectHref(project.id)}/>}
      {active && project.manageable && <>
        <button className="crm-secondary" type="button" onClick={edit}>Editar projeto</button>
        <details className="project-action-menu"><summary>Alterar status <ChevronDown size={15} aria-hidden="true"/></summary>
          <div>{[...statuses,"Arquivado" as const].filter(value=>value!==project.status).map(value=><button
            type="button" className="crm-secondary" key={value} onClick={event=>{
              event.currentTarget.closest("details")?.removeAttribute("open");
              setStatusNext(value);
            }}>{value==="Arquivado" ? "Arquivar projeto" : value}</button>)}</div>
        </details>
      </>}
      {!wide && !focus && <a className="crm-secondary" href="#contexto-projeto" onClick={()=>setNearContext(true)}>Ver contexto</a>}
    </div>
    <div className="project-detail-layout">
      <div className="project-main">
        <section className="project-panel project-progress-panel" aria-label="Progresso e marcos">
          <span className="project-icon"><Target size={24} aria-hidden="true"/></span>
          <div><h2>Progresso do projeto</h2><Progress project={project} large/></div>
          <div className="project-milestones"><span>Marcos ({project.completed} de {project.total})</span>
            <div aria-hidden="true">{milestones.slice(0,10).map(item=><span key={item.id} className={item.done ? "done" : ""} title={item.title}>{item.done && <Check size={13}/>}</span>)}</div>
          </div>
        </section>
        <div className="project-detail-grid">
          <Panel title="Objetivo do projeto" icon={<Target size={19} aria-hidden="true"/>}>
            <p className="project-objective">{project.objective || "Defina o objetivo ao editar o projeto."}</p>
          </Panel>
          <Panel title="Espaço de contexto" icon={<Link2 size={19} aria-hidden="true"/>}>
            <p className="project-muted">Acesse os registros usados nesta iniciativa.</p>
            <div className="project-context-chips"><a href="#entregas">Entregas</a><a href="#planos">Planos</a>
              {!focus && <a href="#contexto-projeto" onClick={()=>setNearContext(true)}>Ver vínculos</a>}
            </div>
            {active && <button className="crm-secondary" type="button" onClick={()=>setKind("plan")}><Plus size={16} aria-hidden="true"/> Criar plano de ação</button>}
          </Panel>
          <Panel title="Próximas entregas" id="entregas">
            {next && <div className="project-next"><strong>Próximo passo</strong>
              <a href={next.href}>{next.title}</a>
              <small>{next.reason} · {next.due ? dateLabel(next.due) : "Sem prazo"}</small>
            </div>}
            {milestones.length ? <ul className="project-deliveries">
              {milestones.map(item=><li id={"entrega-"+item.id} key={item.id}>
                <label><input type="checkbox" checked={item.done} disabled={!active || busy} onChange={event=>toggleDelivery(item.id,event.target.checked)}/>
                  <span>{item.title}</span></label>
                <small>{item.due ? dateLabel(item.due) : item.done ? "Concluída" : ""}</small>
                {tasks.length>0 && active && <select aria-label={"Tarefa de "+item.title} value={item.task ?? ""} disabled={busy}
                  onChange={event=>toggleDelivery(item.id,item.done,event.target.value || null)}>
                  <option value="">Sem tarefa vinculada</option>
                  {tasks.map(task=><option key={task.id} value={task.id}>{task.title}</option>)}
                </select>}
              </li>)}
            </ul> : <p className="project-muted">Nenhuma entrega registrada.</p>}
          </Panel>
          <Panel title="Linha do tempo">
            {project.timeline.length ? <ol className="project-timeline">{project.timeline.map(event=><li key={event.id}>
              <div><strong>{event.action}</strong><small>{timestamp.format(new Date(event.at))}</small></div>
              {event.item ? <a href={event.item.href}>{event.item.title}</a> : event.detail && <p>{event.detail}</p>}
            </li>)}</ol> : <p className="project-muted">As atividades do projeto aparecerão aqui.</p>}
          </Panel>
          <Panel title="Materiais vinculados"><Records items={materials} empty="Nenhum material vinculado."/></Panel>
          <Panel title="Decisões recentes"><Records items={decisions} empty="Nenhuma decisão vinculada."/></Panel>
          <Panel title="Tarefas" id="tarefas"><Records items={tasks} empty="As tarefas vinculadas aparecerão aqui."/></Panel>
          <Panel title="Planos" id="planos">
            <Records items={plans} empty="Nenhum plano vinculado."/>
            {planId && <PlanDetail id={planId} project={project.id}/>}
          </Panel>
        </div>
      </div>
      {!focus && <details id="contexto-projeto" className="project-rail project-panel" open={nearContext}
        onToggle={event=>setNearContext(event.currentTarget.open)}>
        <summary><Layers3 size={19} aria-hidden="true"/> Contexto do projeto</summary>
        <div className="project-rail-content">
          <div><h3><UsersRound size={17} aria-hidden="true"/> Cliente vinculado</h3>
            {project.companyHref ? <a className="project-rail-link" href={project.companyHref}>{project.companyName}<ArrowRight size={16} aria-hidden="true"/></a>
              : <p className="project-muted">Projeto interno</p>}
          </div>
          <div><h3><Video size={17} aria-hidden="true"/> Conteúdos relacionados</h3><Records items={contents} empty="Nenhum conteúdo vinculado."/></div>
          <div><h3><BookOpen size={17} aria-hidden="true"/> Materiais de estudo</h3><Records items={studies} empty="Nenhum estudo vinculado."/></div>
          <div><h3><UsersRound size={17} aria-hidden="true"/> Equipe do projeto</h3>
            <ul className="project-people">{project.team.map(person=><li key={person.id}><span className="project-avatar" aria-hidden="true">{initials(person.name)}</span>
              <span>{person.name}<small>{person.id===project.owner ? "Responsável" : "Equipe do projeto"}</small></span></li>)}</ul>
            {active && project.manageable && <button className="crm-secondary" type="button" onClick={edit}>Gerenciar equipe</button>}
          </div>
          {project.status!=="Rascunho" && <div><h3><Link2 size={17} aria-hidden="true"/> Vínculos</h3>
            <ContextPanel record={ref} embedded editable={active} onChange={refresh}/>
          </div>}
        </div>
      </details>}
    </div>
    {kind && <ActionDialog kind={kind} project={project} me={project.me} close={()=>setKind(undefined)} saved={item=>{
      setKind(undefined);refresh();
      setNotice(item.title+" foi vinculado ao projeto.");
      if (kind==="note" || kind==="plan") window.location.assign(item.href);
    }}/>}
    {statusNext && <ProjectDialog title={statusNext==="Arquivado" ? "Arquivar projeto?" : "Alterar status do projeto"} close={()=>setStatusNext(undefined)} busy={busy}>
      <p>{statusNext==="Arquivado" ? "O projeto sairá das buscas e poderá ser recuperado em Arquivados com os mesmos vínculos." : "Novo status: "+statusNext+"."}</p>
      {error && <p role="alert">{error}</p>}
      <div className="project-inline"><button type="button" className="crm-primary" disabled={busy}
        onClick={()=>void change({action:"status",status:statusNext},"Status atualizado.")}>Confirmar</button>
        <button type="button" className="crm-secondary" disabled={busy} onClick={()=>setStatusNext(undefined)}>Cancelar</button></div>
    </ProjectDialog>}
  </div>;
}

function PlanDetail({id,project}:{id:string;project:string}) {
  const query=useWorkspaceQuery<{title:string;objective:string;steps:string[];revision:number;editable:boolean}>(
    "/api/projetos/acoes?"+new URLSearchParams({id,project}),"Plano indisponível.");
  const [editing,setEditing]=useState(false);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const plan=query.data;
  if (!plan) return <p role={query.error ? "alert" : "status"}>{query.error?.message ?? "Carregando plano…"}</p>;
  return <div className="project-plan"><h3>{plan.title}</h3><p>{plan.objective}</p><ol>{plan.steps.map((step,index)=><li key={index}>{step}</li>)}</ol>
    <ContextPanel record={{kind:"plan",id,scope:""}} editable={plan.editable}/>
    {plan.editable && <button className="crm-secondary" type="button" onClick={()=>setEditing(true)}>Editar plano</button>}
    {editing && <ProjectDialog title="Editar plano" busy={busy} close={()=>setEditing(false)}><form className="project-form" onSubmit={event=>{
      event.preventDefault();
      const values=new FormData(event.currentTarget);
      setBusy(true);setError("");
      void writeWorkspace("/api/projetos/acoes",{id,project,revision:plan.revision,title:values.get("title"),objective:values.get("objective"),
        steps:String(values.get("steps")).split("\n").map(step=>step.trim()).filter(Boolean)},failure,"PATCH")
        .then(()=>{setEditing(false);query.refresh();}).catch(problem=>setError(workspaceError(problem,failure).message)).finally(()=>setBusy(false));
    }}>
      <label>Título<input name="title" required maxLength={240} defaultValue={plan.title}/></label>
      <label>Objetivo<textarea name="objective" required maxLength={6000} defaultValue={plan.objective}/></label>
      <label>Próximos passos<textarea name="steps" rows={4} defaultValue={plan.steps.join("\n")}/></label>
      {error && <p role="alert">{error}</p>}
      <button className="crm-primary" disabled={busy}>Salvar plano</button>
    </form></ProjectDialog>}
  </div>;
}

const subscribeToLocation = (read:()=>void) => {
  window.addEventListener("popstate",read);
  return ()=>window.removeEventListener("popstate",read);
};

export default function ProjectsPage() {
  const search=useSyncExternalStore(subscribeToLocation,()=>window.location.search,()=>null);
  return search===null ? <WorkspaceShell current="/projetos" title="Projetos">
    <p role="status">Carregando projetos…</p>
  </WorkspaceShell> : <ProjectsScreen/>;
}

function ProjectsScreen() {
  const [id]=useState(()=>initialParams().get("id") ?? "");
  const [filters,setFilters]=useState(initialFilters);
  const [focus,setFocus]=useState(false);
  const [wizard,setWizard]=useState<Template>();
  const q=useDeferredValue(filters.q);
  const filterParams=new URLSearchParams(filters).toString();
  const returnQuery="&"+new URLSearchParams({retorno:filterParams.toString()});
  const list=useWorkspaceQuery<ProjectList>(id ? "" : "/api/projetos?"+new URLSearchParams({...filters,q}),failure);
  const project=useWorkspaceQuery<ProjectDetail>(id ? "/api/projetos?"+new URLSearchParams({id}) : "",failure);
  const options=useWorkspaceQuery<ProjectList>(wizard ? "/api/projetos?opcoes=1" : "",failure);
  const update=(patch:Partial<typeof filters>)=>setFilters(value=>({...value,pagina:"1",...patch}));
  useEffect(()=>{
    if (!id) window.history.replaceState(null,"","/projetos?"+filterParams);
  },[id,filterParams]);
  const edit=()=>setWizard("Em branco");
  const close=()=>setWizard(undefined);

  return <WorkspaceShell current="/projetos" title="Projetos" recordFocus={focus}>
    {id ? <>
      {project.loading && !project.data && <p role="status">Carregando projeto…</p>}
      {project.error && <p className="crm-error" role="alert">{project.error.message} <a href="/projetos">Voltar a Projetos</a></p>}
      {!project.error && project.data && <ProjectWorkspace project={project.data} returnHref={"/projetos?"+filterParams} refresh={project.refresh}
        edit={edit} focus={focus} setFocus={setFocus}/>}
    </> : <div className="projects-root">
      <nav className="project-breadcrumb" aria-label="Localização"><span>Meu espaço</span><span aria-current="page">Projetos</span></nav>
      <AccentSurface variant="wave" className="project-list-hero">
        <div><h1>Projetos</h1><p>Reúna o trabalho, as entregas e o conhecimento de cada iniciativa.</p></div>
        <div className="project-template-panel">
          <span className="project-icon"><Layers3 size={25} aria-hidden="true"/></span>
          <div><h2>Modelos de projeto</h2><p>Comece com uma estrutura pronta para editar.</p></div>
          <div className="project-inline">
            {categoryTemplates.map(value=><button className="crm-secondary" type="button" key={value} onClick={()=>setWizard(value)}>
              <FileText size={15} aria-hidden="true"/>{value}
            </button>)}
          </div>
        </div>
      </AccentSurface>
      <div className="project-toolbar" aria-label="Filtros de projetos">
        <label className="project-search"><Search size={17} aria-hidden="true"/>
          <input type="search" aria-label="Buscar projeto" placeholder="Buscar projeto…" maxLength={120} value={filters.q} onChange={event=>update({q:event.target.value})}/>
        </label>
        <label><span className="project-sr-only">Status</span><select value={filters.status} onChange={event=>update({status:event.target.value})}>
          <option>Todos os ativos</option>{[...statuses,"Rascunho","Arquivado"].map(value=><option key={value}>{value}</option>)}
        </select></label>
        <label><span className="project-sr-only">Cliente</span><select value={filters.cliente} onChange={event=>update({cliente:event.target.value})}>
          <option value="">Todos os clientes</option><option value="interno">Projetos internos</option>
          {list.data?.accounts.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label>
        <label><span className="project-sr-only">Categoria</span><select value={filters.categoria} onChange={event=>update({categoria:event.target.value})}>
          <option value="">Todas as categorias</option>{categories.map(item=><option key={item}>{item}</option>)}
        </select></label>
        <div className="project-switch" role="group" aria-label="Visualização">
          <button aria-label="Grade" aria-pressed={filters.vista==="grade"} type="button" onClick={()=>update({vista:"grade"})}><LayoutGrid size={18} aria-hidden="true"/></button>
          <button aria-label="Lista" aria-pressed={filters.vista==="lista"} type="button" onClick={()=>update({vista:"lista"})}><List size={18} aria-hidden="true"/></button>
        </div>
        <button className="crm-primary" type="button" onClick={edit}><Plus size={19} aria-hidden="true"/> Novo projeto</button>
      </div>
      {list.loading && <p role="status">Carregando projetos…</p>}
      {list.error && <p className="crm-error" role="alert">{list.error.message} <button type="button" className="crm-secondary" onClick={list.refresh}>Tentar novamente</button></p>}
      {list.data && (list.data.projects.length ? <div className="project-list" data-view={filters.vista}>
        {list.data.projects.map(item=><ProjectTile project={item} key={item.id} returnQuery={returnQuery}/>)}
      </div> : <section className="project-empty"><span className="project-icon"><FolderOpen size={30} aria-hidden="true"/></span>
        <h2>{filters.status==="Pausado" ? "Nenhum projeto pausado" : "Nenhum projeto encontrado"}</h2>
        <p>{filters.q || filters.cliente || filters.categoria ? "Ajuste a busca ou os filtros." : "Use os filtros para ver outros estados ou inicie uma iniciativa."}</p>
      </section>)}
      {(filters.pagina!=="1" || list.data?.next) && <div className="project-inline project-pagination">
        <button type="button" className="crm-secondary" disabled={filters.pagina==="1" || list.loading}
          onClick={()=>update({pagina:String(Number(filters.pagina)-1)})}>Anterior</button>
        <button type="button" className="crm-secondary" disabled={!list.data?.next || list.loading}
          onClick={()=>update({pagina:String(Number(filters.pagina)+1)})}>Próxima <ArrowRight size={16} aria-hidden="true"/></button>
      </div>}
    </div>}
    {wizard && (options.data ? <ProjectWizard options={options.data} project={project.data} initial={wizard} close={close}
      saved={project.refresh} returnQuery={returnQuery}/> : <ProjectDialog title="Projeto" close={close}>
      {options.error ? <p role="alert">{options.error.message} <button type="button" className="crm-secondary" onClick={options.refresh}>Tentar novamente</button></p> :
        <p role="status">Carregando opções…</p>}
    </ProjectDialog>)}
  </WorkspaceShell>;
}
