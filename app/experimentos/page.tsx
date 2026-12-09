"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, CheckCircle2, ClipboardCheck, Clock3, FileText, FlaskConical, Lightbulb,
  Link2, ListChecks, Pencil, Plus, Search, Target, Workflow } from "lucide-react";
import { DeleteButton } from "@/components/ui/delete-button";
import { ContextPanel, ProjectDialog } from "../projetos/context-panel";
import { dateLabel, normalize, today } from "../crm/model";
import { WorkspaceShell } from "../workspace/shell";
import { AccentSurface } from "../workspace/accent-surface";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import { FlowCard, FlowError, FlowHeading, FlowLinks, InsightDialog } from "../radar/ui";
import { experimentHref, externalHref, newExperimentHref, pointerKey, signalHref, type OriginLink, type Pointer, type RadarSignal } from "../radar/flow-model";
import { ExperimentEditor, type Save } from "./editor";
import { DecisionPicker } from "./decision-picker";
import { nextSteps, outcomes, statuses, type Experiment, type ExperimentData } from "./model";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "../execucao/workspace.css";
import "../radar/workspace.css";

const subscribe = (listener: () => void) => {
  addEventListener("popstate",listener);addEventListener("hashchange",listener);
  return () => {removeEventListener("popstate",listener);removeEventListener("hashchange",listener);};
};
const snapshot = () => location.search+"|"+location.hash;
const dated = (item:Experiment) => item.reviewDate || item.endDate;
const due = (item:Experiment) => item.status==="Em andamento" && !!dated(item) && dated(item)<=today();
const empty = { q:"",status:"",theme:"",company:"",project:"",outcome:"" };

function ExperimentList({data}:{data:ExperimentData}) {
  const [filters,setFilters]=useState(empty);
  const [view,setView]=useState<"work"|"all">("work");
  const filter=(key:keyof typeof empty,value:string)=>setFilters(prior=>({...prior,[key]:value,...(key==="company" ? {project:""} : {})}));
  const counts = statuses.map(status=>data.tests.filter(item=>item.status===status && !item.example).length);
  const selected=(view==="all" || filters.status ? data.tests : data.tests.filter(item=>item.status!=="Concluído"))
    .filter(item=>[["status",item.status],["theme",item.theme],["company",item.company],["project",item.project],["outcome",item.outcome || (item.result ? "Observado" : "")]]
      .every(([key,value])=>!filters[key as keyof typeof empty] || filters[key as keyof typeof empty]===value))
    .filter(item=>normalize([item.title,item.metric,item.hypothesis,item.learning].join(" ")).includes(normalize(filters.q)))
    .sort((a,b)=>Number(a.example || false)-Number(b.example || false) || Number(due(b))-Number(due(a)) ||
      (a.status==="Em andamento" && b.status==="Em andamento" ? (dated(a) || "9999").localeCompare(dated(b) || "9999") : 0));
  const themes=[...new Set(data.tests.map(({theme})=>theme).filter(Boolean))];
  return <>
    <FlowHeading icon={FlaskConical} title="Memória de experimentos" subtitle="Acompanhe o que está em teste, revise resultados e recupere aprendizados."
      action={<a className="crm-primary" href={newExperimentHref()}><Plus size={19} aria-hidden="true"/>Novo experimento</a>}/>
    <div className="p11-metrics">
      {statuses.map((status,i)=>{
        const Icon=[FileText,FlaskConical,CheckCircle2][i];
        return <AccentSurface key={status} tone="quiet" className="p11-metric"><Icon size={24} aria-hidden="true"/><div><strong>{counts[i]}</strong><span>{status}</span></div></AccentSurface>;
      })}
      <AccentSurface tone="quiet" className="p11-metric"><Clock3 size={24} aria-hidden="true"/><div>
        <strong>{data.tests.filter(item=>due(item) && !item.example).length}</strong><span>Para revisar</span></div></AccentSurface>
    </div>
    <div className="p11-segments" role="group" aria-label="Visão dos experimentos">
      <button type="button" aria-pressed={view==="work"} onClick={()=>{setView("work");setFilters(empty);}}><FlaskConical size={17} aria-hidden="true"/>Em foco</button>
      <button type="button" aria-pressed={view==="all"} onClick={()=>{setView("all");setFilters(empty);}}><ListChecks size={17} aria-hidden="true"/>Todos os testes</button>
    </div>
    <div className="p11-filter-bar">
      <label className="p11-search"><Search size={18} aria-hidden="true"/><span className="sr-only">Buscar experimento</span>
        <input type="search" placeholder="Buscar experimento…" value={filters.q} onChange={e=>filter("q",e.target.value)}/></label>
      <label>Status<select value={filters.status} onChange={e=>filter("status",e.target.value)}><option value="">Todos</option>{statuses.map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Tema<select value={filters.theme} onChange={e=>filter("theme",e.target.value)}><option value="">Todos</option>{themes.map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Cliente<select value={filters.company} onChange={e=>filter("company",e.target.value)}><option value="">Todos</option>{data.clients.map(value=><option key={value.id} value={value.id}>{value.title}</option>)}</select></label>
      <label>Projeto<select value={filters.project} onChange={e=>filter("project",e.target.value)}><option value="">Todos</option>{data.projects
        .filter(value=>!filters.company || value.company===filters.company).map(value=><option key={value.id} value={value.id}>{value.title}</option>)}</select></label>
      <label>Resultado<select value={filters.outcome} onChange={e=>{filter("outcome",e.target.value);if(e.target.value)setView("all");}}><option value="">Todos</option>{outcomes.map(value=><option key={value}>{value}</option>)}</select></label>
    </div>
    <div className="p11-stack">
      {!selected.length && <p className="p11-empty">Nenhum experimento neste recorte. Crie um teste ou ajuste os filtros.</p>}
      {selected.map(item=><AccentSurface className="p11-experiment-row" tone="quiet" key={item.id}>
        <span className="p11-heading-icon"><FlaskConical size={22} aria-hidden="true"/></span>
        <div><h2><a href={experimentHref(item.id)}>{item.title}</a></h2>
          <p>{item.metric || item.hypothesis || "Métrica a definir"}{item.company && " · "+(data.clients.find(client=>client.id===item.company)?.title || "Cliente vinculado")}</p>
        </div>
        <div className="p11-meta">
          {item.example && <span className="p11-chip p11-example">Exemplo</span>}
          <span className={"p11-chip"+(due(item) ? " p11-due" : item.status==="Em andamento" ? " p11-lime" : "")}>{due(item) ? "Revisar" : item.status}</span>
          {dated(item) && <span><CalendarDays size={16} aria-hidden="true"/>{dateLabel(dated(item))}</span>}
          <a className="p11-icon-link" href={experimentHref(item.id)} aria-label={"Abrir "+item.title}><ArrowRight size={19} aria-hidden="true"/></a>
        </div>
      </AccentSurface>)}
    </div>
  </>;
}

function ExperimentDetail({ item,data,save,send,busy,error,historical }: {
  item:Experiment; data:ExperimentData; save:Save; send:(body:Record<string,unknown>)=>Promise<boolean>; busy:boolean; error:string; historical:boolean;
}) {
  const [dialog,setDialog]=useState<"log"|"complete"|"insight"|"task">();
  const [linking,setLinking]=useState(false);
  const [feedback,setFeedback]=useState<OriginLink>();
  const [shareError,setShareError]=useState("");
  const [sharing,setSharing]=useState(false);
  const receipt=useRef({signature:"",id:""});
  const linked=data.links.filter(link=>link.experiment===item.id);
  const reference=item.reference && data.references[pointerKey(item.reference)];
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !dialog) return;
    const change={action:dialog,...Object.fromEntries(new FormData(event.currentTarget))};
    const signature=JSON.stringify(change);
    if (receipt.current.signature!==signature) receipt.current={signature,id:crypto.randomUUID()};
    if (!await save(item.id,item.revision,change,receipt.current.id)) return;
    setDialog(undefined);receipt.current={signature:"",id:""};
  }
  async function share() {
    if (sharing) return;
    setSharing(true);setShareError("");
    try {
      const receipt=await writeWorkspace<{href:string}>("/api/radar",{action:"material",origin:{kind:"experiment",id:item.id,version:item.revision}},
        "Não foi possível guardar o aprendizado.");
      setFeedback({href:receipt.href,title:"Abrir aprendizado na Biblioteca"});
    } catch(problem) {setShareError(workspaceError(problem,"Não foi possível guardar o aprendizado.").message);}
    finally {setSharing(false);}
  }
  const running=item.status==="Em andamento";
  const completed=item.status==="Concluído";
  const canShare=completed && item.flow && !!item.completed;
  const next=item.nextStep==="Repetir" || item.nextStep==="Ajustar" ? item.nextStep : "";
  return <>
    <a className="p11-back" href="/experimentos"><ArrowLeft size={17} aria-hidden="true"/>Memória de experimentos</a>
    <FlowHeading icon={FlaskConical} title={item.title} subtitle={historical ? "Conclusão e evidências na versão "+item.revision+"." : [item.status,item.context,item.theme].filter(Boolean).join(" · ")}
      action={historical ? <a className="crm-secondary" href={experimentHref(item.id)}>Abrir versão atual</a> : running ?
        <button type="button" className="crm-primary" onClick={()=>setDialog("complete")}><ClipboardCheck size={19} aria-hidden="true"/>Registrar conclusão</button> :
        completed && next && canShare ? <a className="crm-primary" href={newExperimentHref({anterior:item.id,seguir:next})}><Plus size={19} aria-hidden="true"/>{next} experimento</a> :
        !completed ? <a className="crm-primary" href={"/experimentos?editar="+encodeURIComponent(item.id)}><Pencil size={17} aria-hidden="true"/>Abrir rascunho</a> : undefined}/>
    {!dialog && <FlowError problem={error}/>}
    {item.example && <p className="p11-notice">Experimento de exemplo.</p>}
    <div className="p11-two-columns">
      <div className="p11-stack">
        <FlowCard title="Hipótese" icon={Target}>
          <p className="p11-prose">{item.hypothesis || "Hipótese a definir."}</p>
          {item.objective && <p><strong>Objetivo</strong> · {item.objective}</p>}
        </FlowCard>
        <FlowCard title="Metodologia" icon={Workflow}>
          <dl className="p11-details"><div><dt>Variável</dt><dd>{item.variable || "A definir"}</dd></div>
            <div><dt>Métrica</dt><dd>{item.metric || "A definir"}</dd></div>
            {item.variants && <><div><dt>Versão A</dt><dd>{item.variants.a}</dd></div><div><dt>Versão B</dt><dd>{item.variants.b}</dd></div></>}
          </dl>
          {item.methodology && <p className="p11-prose">{item.methodology}</p>}
          {running && !historical && <a className="p11-inline" href={"/experimentos?editar="+encodeURIComponent(item.id)}><Pencil size={16} aria-hidden="true"/>Editar teste</a>}
        </FlowCard>
        {completed && <FlowCard title="Conclusão" icon={CheckCircle2}>
          <span className={"p11-chip"+(item.outcome==="Inconclusivo" ? " p11-due" : " p11-lime")}>{item.example ? "Resultado do exemplo" : item.outcome==="Inconclusivo" ? "Inconclusivo" : item.outcome==="Observado" ? "Resultado observado" : "Resultado registrado"}</span>
          <p className="p11-prose">{item.result || "Sem resultado registrado."}</p>
          {item.limitations && <div><h3>Limitações</h3><p className="p11-prose">{item.limitations}</p></div>}
          {item.learning && <div><h3>Aprendizado</h3><p className="p11-prose">{item.learning}</p></div>}
          {item.nextStep && <p><strong>Encaminhamento</strong> · {item.nextStep}</p>}
          {canShare && <div className="p11-actions">
            <button type="button" className="crm-secondary" onClick={()=>setDialog("insight")}><Lightbulb size={17} aria-hidden="true"/>Compartilhar insight</button>
            {!item.company && !item.project && item.learning && <button type="button" className="crm-secondary" disabled={sharing} onClick={()=>void share()}>
              <BookOpen size={17} aria-hidden="true"/>{sharing ? "Guardando…" : "Guardar aprendizado na Biblioteca"}</button>}
          </div>}
          <FlowError problem={shareError}/>
          {feedback && <p className="p11-feedback" role="status"><a href={feedback.href}>{feedback.title}</a></p>}
        </FlowCard>}
        <FlowCard title="Tarefas do teste" icon={ListChecks}>
          {!item.tasks?.length && <p className="p11-subtle">Adicione as ações necessárias para executar o teste.</p>}
          {!!item.tasks?.length && <ul className="p11-links">{item.tasks.map(task=><li key={task.id}>
            <label className="p11-check"><input type="checkbox" checked={task.done} disabled={busy || historical || completed}
              onChange={event=>void save(item.id,item.revision,{action:"check",task:task.id,done:event.target.checked},crypto.randomUUID())}/>{task.title}</label>
          </li>)}</ul>}
          {!completed && !historical && <button type="button" className="crm-secondary" onClick={()=>setDialog("task")}><Plus size={17} aria-hidden="true"/>Adicionar tarefa</button>}
        </FlowCard>
        <FlowCard title="Registros e evidências" icon={ClipboardCheck}>
          {!item.evidence?.length && <p className="p11-subtle">Os registros de execução e as evidências aparecem aqui.</p>}
          {!!item.evidence?.length && <ol className="p11-timeline">
            {[...item.evidence].reverse().map(entry=><li key={entry.id}>
              <small>{dateLabel(entry.at.slice(0,10))} · {data.members.find(member=>member.id===entry.author)?.title || "Equipe"}</small>
              <p className="p11-prose">{entry.note}</p>
              {externalHref(entry.url) && <a className="p11-inline" href={externalHref(entry.url)} target="_blank" rel="noreferrer">Abrir evidência</a>}
            </li>)}
          </ol>}
          {running && !historical && <button type="button" className="crm-secondary" onClick={()=>setDialog("log")}><Plus size={17} aria-hidden="true"/>Adicionar registro</button>}
        </FlowCard>
      </div>
      <aside className="p11-stack" aria-label="Contexto do experimento">
        <FlowCard title="Período e revisão" icon={CalendarDays}>
          <dl className="p11-details"><div><dt>Início</dt><dd>{item.startDate ? dateLabel(item.startDate) : "A definir"}</dd></div>
            <div><dt>Fim</dt><dd>{item.endDate ? dateLabel(item.endDate) : "A definir"}</dd></div>
            <div><dt>Revisão</dt><dd>{item.reviewDate ? dateLabel(item.reviewDate) : "A definir"}</dd></div>
            <div><dt>Responsável</dt><dd>{data.members.find(value=>value.id===item.owner)?.title || "A definir"}</dd></div>
            {item.author && <div><dt>Último registro</dt><dd>{data.members.find(value=>value.id===item.author)?.title || "Equipe"}{item.updated && " · "+dateLabel(item.updated.slice(0,10))}</dd></div>}
          </dl>
        </FlowCard>
        <FlowCard title="Contexto e vínculos" icon={Link2}>
          <FlowLinks items={[
            ...(item.recordId ? [{href:signalHref(item.recordId),title:data.signals.find(signal=>signal.id===item.recordId)?.title || "Novidade do Radar"}] : []),
            ...(reference ? [reference] : []),
            ...(item.parent ? [{href:"/experimentos?"+new URLSearchParams({teste:item.parent.id,versao:String(item.parent.version)}),title:"Conclusão do teste anterior"}] : []),
            ...data.projects.filter(project=>project.id===item.project).map(project=>({href:"/projetos?"+new URLSearchParams({id:project.id}),title:project.title})),
          ]}/>
          {item.reference && !reference && <p className="p11-subtle">Referência indisponível ou arquivada.</p>}
          {linked.length>0 && <ul className="p11-links">{linked.map(link=><li key={link.id} className="p11-linked">
            <a href={"/carteira?"+new URLSearchParams({vista:"contas",conta:link.company})+"#decisao-"+link.id}>{link.title}{link.archived && " · Cliente na Lixeira"}</a>
            {!historical && !link.archived && <DeleteButton label={"Retirar vínculo com "+link.title} disabled={busy} onClick={()=>void send({experiment:item.id,decision:link.id,linked:false})}/>}
          </li>)}</ul>}
          {!historical && <>
            <button type="button" className="crm-secondary" aria-expanded={linking} onClick={()=>setLinking(!linking)}>Vincular decisão</button>
            {linking && <DecisionPicker linked={new Set(linked.map(link=>link.id))} disabled={busy} save={decision=>send({experiment:item.id,decision,linked:true})}/>}
            <ContextPanel record={{kind:"experiment",id:item.id,scope:""}}/>
          </>}
        </FlowCard>
      </aside>
    </div>
    {dialog==="insight" && <InsightDialog initialTitle={item.title} initialBody={item.learning} origin={{kind:"experiment",id:item.id,version:item.revision}}
      sourceTitle={item.title} close={()=>setDialog(undefined)} saved={href=>{setDialog(undefined);setFeedback({href,title:"Abrir insight compartilhado"});}}/>}
    {(dialog==="log" || dialog==="complete" || dialog==="task") && <ProjectDialog title={dialog==="log" ? "Adicionar registro" : dialog==="task" ? "Adicionar tarefa" : "Registrar conclusão"} close={()=>setDialog(undefined)} busy={busy} drawer>
      <form className="p11-form p11-dialog-content" onSubmit={submit}>
        {dialog==="task" ? <label>Tarefa<input name="title" required maxLength={240}/></label> : dialog==="log" ? <>
          <label>O que aconteceu?<textarea rows={5} name="note" maxLength={12000} required/></label>
          <label>Link da evidência, opcional<input type="url" name="url" maxLength={4000} placeholder="https://"/></label>
        </> : <>
          <label>Tipo de resultado<select name="outcome">{outcomes.map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Resultado<textarea name="result" rows={3} maxLength={12000} required placeholder="O que os dados mostraram?"/></label>
          <label>Limitações<textarea name="limitations" rows={3} maxLength={12000} placeholder="O que pode ter afetado a leitura?"/></label>
          <label>Aprendizado<textarea name="learning" rows={3} maxLength={12000} required placeholder="O que vale levar para o próximo teste?"/></label>
          <label>Encaminhamento<select name="nextStep">{nextSteps.map(value=><option key={value}>{value}</option>)}</select></label>
        </>}
        <FlowError problem={error}/>
        <div className="p11-actions"><button type="button" className="crm-secondary" onClick={()=>setDialog(undefined)} disabled={busy}>Cancelar</button>
          <button className="crm-primary" disabled={busy}>{busy ? "Salvando…" : dialog==="log" ? "Salvar registro" : dialog==="task" ? "Salvar tarefa" : "Concluir experimento"}</button></div>
      </form>
    </ProjectDialog>}
  </>;
}

export default function Experiments() {
  const url=useSyncExternalStore(subscribe,snapshot,()=>"/");
  const [search,hash]=url.split("|");
  const params=new URLSearchParams(search);
  const id=params.get("editar") || params.get("teste") || (hash?.startsWith("#experimento-") ? hash.slice(13) : "");
  const repeat=params.get("seguir")==="Repetir" ? "Repetir" : params.get("seguir")==="Ajustar" ? "Ajustar" : undefined;
  const previous=repeat && params.get("anterior");
  const creating=params.has("novo") || params.has("editar");
  const historical=params.has("versao");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const read=useWorkspaceQuery<ExperimentData>("/api/experimentos","Não foi possível carregar os experimentos.");
  const versions=useWorkspaceQuery<{item:Experiment}>(historical && id ? "/api/experimentos?"+new URLSearchParams({teste:id,versao:params.get("versao") || ""}) : "","Versão indisponível.");
  const source=useWorkspaceQuery<{item:RadarSignal}>(params.has("origem") ? "/api/experimentos?"+new URLSearchParams({origem:params.get("origem") || ""}) : "","Novidade indisponível.");
  const material=useWorkspaceQuery<{reference:Pointer;title:string;source?:RadarSignal}>(params.has("material") ? "/api/experimentos?"+new URLSearchParams({referencia:params.get("material") || "",...(params.has("versaoMaterial") ? {versao:params.get("versaoMaterial") || ""} : {})}) : "","Material indisponível.");
  const data=read.data;
  const item=historical ? versions.data?.item : data?.tests.find(test=>test.id===(previous || id));
  const routeError=versions.error || source.error || material.error;
  async function write(body:Record<string,unknown>,method:string) {
    if (busy) return false;
    setBusy(true);setError("");
    try {await writeWorkspace("/api/experimentos",body,"Não foi possível salvar a alteração.",method);read.refresh();return true;}
    catch(problem){setError(workspaceError(problem,"Não foi possível salvar a alteração.").message);return false;}
    finally{setBusy(false);}
  }
  return <WorkspaceShell current="/experimentos" title="Memória de experimentos">
    <div className="p11-workspace">
      <FlowError problem={read.error?.message} retry={read.refresh}/>
      <FlowError problem={routeError?.message}/>
      {(read.loading && !data || versions.loading || source.loading || material.loading) && <p role="status">Carregando experimento…</p>}
      {data && !routeError && !versions.loading && !source.loading && !material.loading && (
        creating && (!params.has("editar") || item && item.status!=="Concluído") && (!previous || item?.completed) ?
          <ExperimentEditor key={[item?.id,params.get("origem"),params.get("material"),repeat].join("/")} data={data}
            seed={{item,repeat,source:source.data?.item || material.data?.source,material:material.data}} busy={busy} error={error}
            onSave={(id,revision,change,command)=>write({id,revision,change,command},"PUT")}/> :
        item ? <ExperimentDetail key={item.id} item={item} data={data} busy={busy} error={error} historical={historical}
          save={(id,revision,change,command)=>write({id,revision,change,command},"PUT")} send={body=>write(body,"POST")}/> :
        id || previous ? <p className="p11-empty">Experimento indisponível. <a href="/experimentos">Voltar à memória</a></p> :
        <ExperimentList data={data}/>
      )}
    </div>
  </WorkspaceShell>;
}
