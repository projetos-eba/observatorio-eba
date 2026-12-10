"use client";

import { useDeferredValue, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown, Link2, Plus, Search, X } from "lucide-react";
import { TemplateApply } from "../configuracoes/template-apply";
import { channels, formats } from "../conteudo/model";
import { taskKinds } from "../execucao/model";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { recordKey, recordKinds, recordLabels, type RecordKind, type RecordRef, type WorkspaceRecord } from "../workspace/records";
import { useWorkspaceQuery } from "../workspace/use-query";
import { type ContextData, type Option, type Relation } from "./model";
import "./projects.css";

const failure = "Não foi possível carregar o contexto.";
const writeError = "Não foi possível salvar a alteração.";
export type ActionKind = "task" | "note" | "piece" | "plan" | "experiment";
const actionLabel: Record<ActionKind, string> = {
  task:"Nova tarefa", note:"Adicionar nota", piece:"Criar pauta", plan:"Criar plano de ação", experiment:"Planejar experimento",
};
const sourceRef = ({kind,id,scope}: RecordRef): RecordRef => ({kind,id,scope});

export function ProjectDialog({ title, close, children, busy=false, drawer=false }: {
  title: string; close:()=>void; children:ReactNode; busy?:boolean; drawer?:boolean;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(()=>{
    const dialog=panel.current;
    const opener=document.activeElement;
    dialog?.showModal();
    return ()=>{
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  },[]);
  return <dialog ref={panel} className="hub-dialog project-dialog" data-drawer={drawer || undefined} aria-labelledby={id}
    onKeyDown={event=>{
      if(event.key==="Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
        event.preventDefault();
        if(!busy) close();
      }
    }} onCancel={event=>{event.preventDefault();if(!busy)close();}}>
    <div className="project-dialog-head"><h2 id={id}>{title}</h2>
      <button className="icon-action" type="button" onClick={close} disabled={busy} aria-label="Fechar"><X size={20} aria-hidden="true"/></button>
    </div>
    {children}
  </dialog>;
}

export function contextUrl(ref: RecordRef, extra: Record<string,string> = {}) {
  return "/api/contexto?" + new URLSearchParams({...sourceRef(ref),...extra});
}

function ContextCombobox({ label, options, term, setTerm, busy, choose }: {
  label:string; options:WorkspaceRecord[]; term:string; setTerm:(value:string)=>void;
  busy:boolean; choose:(value:WorkspaceRecord)=>void;
}) {
  const id=useId();
  const [position,setPosition]=useState(-1);
  const [expanded,setExpanded]=useState(true);
  const selected=options[position];
  const show=expanded && options.length>0;
  return <div className="project-picker">
    <label htmlFor={id}>{label}</label>
    <div className="project-search"><Search size={17} aria-hidden="true"/>
      <input id={id} role="combobox" type="search" aria-autocomplete="list" aria-expanded={show}
        aria-controls={id+"-options"} aria-activedescendant={show && selected ? id+"-"+position : undefined}
        value={term} maxLength={120} onFocus={()=>setExpanded(true)} onChange={event=>{
          setTerm(event.target.value);setExpanded(true);setPosition(-1);
        }} onKeyDown={event=>{
          if (event.key==="Escape" && show) {
            event.preventDefault();event.stopPropagation();setExpanded(false);
          } else if ((event.key==="ArrowDown" || event.key==="ArrowUp") && options.length) {
            event.preventDefault();
            setExpanded(true);
            const step=event.key==="ArrowDown" ? 1 : -1;
            setPosition(index=>index<0 ? step>0 ? 0 : options.length-1 : (index+step+options.length)%options.length);
          } else if (event.key==="Enter" && show && selected && !busy) {
            event.preventDefault();choose(selected);
          }
        }}/>
    </div>
    <ul id={id+"-options"} role="listbox" aria-label={label} hidden={!show}>
      {options.map((option,index)=><li id={id+"-"+index} role="option" aria-selected={index===position} key={recordKey(option)}
        onMouseDown={event=>event.preventDefault()} onClick={()=>{if(!busy)choose(option);}}>
        <span>{option.title}</span><small>{option.kind==="project" ? option.excerpt : option.subtype || recordLabels[option.kind]}</small>
      </li>)}
    </ul>
  </div>;
}

export function useContext(ref?: RecordRef) {
  return useWorkspaceQuery<ContextData>(ref ? contextUrl(ref) : "",failure);
}

type ProjectForAction = {id:string; title:string; team:Option[]};
export function ContextPanel({ record, editable=true, defaultOpen=false, embedded=false, onChange }: {
  record:RecordRef; editable?:boolean; defaultOpen?:boolean; embedded?:boolean; onChange?:()=>void;
}) {
  const fromProject=record.kind==="project";
  const [open,setOpen]=useState(defaultOpen);
  const [mode,setMode]=useState<"link" | ActionKind>();
  const [term,setTerm]=useState("");
  const termDeferred=useDeferredValue(term);
  const [filter,setFilter]=useState<RecordKind | "">("");
  const [selected,select]=useState<WorkspaceRecord>();
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [action,setAction]=useState<{project:ProjectForAction;kind:ActionKind;source:WorkspaceRecord}>();
  const summary = useContext(open || embedded ? record : undefined);
  const results = useWorkspaceQuery<ContextData>(mode && termDeferred.trim().length>=2
    ? contextUrl(record,{q:termDeferred,tipo:filter}) : "",failure);
  const config = useWorkspaceQuery<ContextData>(mode && mode!=="link" && selected
    ? contextUrl(record,{project:selected.id}) : "",failure);
  const data=summary.data;
  const relations=data?.relations ?? [];
  const active=relations.filter(item=>item.linked);
  const removed=relations.filter(item=>!item.linked);
  const canConvert=record.kind==="note" || record.kind==="material" || record.kind==="capture";
  const supported: ActionKind[] = record.kind==="capture" ? ["task"] : ["task","piece","plan","experiment"];
  const suggestions=termDeferred===term ? results.data?.candidates ?? [] : [];
  const candidates=(mode==="link" ? suggestions.filter(item=>!active.some(link=>recordKey(link.item)===recordKey(item))) :
    term.trim().length>=2 ? suggestions : active.map(link=>link.item));
  function show(next:"link" | ActionKind) {
    setTerm("");setFilter("");select(undefined);setError("");setMode(next);
  }
  async function link(value:WorkspaceRecord, linked:boolean, revision:number) {
    if (busy) return;
    setBusy(true);setError("");setNotice("");
    try {
      await writeWorkspace("/api/contexto",{
        project:fromProject ? record.id : value.id, record:sourceRef(fromProject ? value : record),
        linked,revision,command:crypto.randomUUID(),
      },writeError,"PUT");
      summary.refresh();onChange?.();setMode(undefined);
      setNotice(linked ? "Vínculo salvo." : "Vínculo removido. Você pode restaurá-lo no histórico.");
    } catch (problem) { setError(workspaceError(problem,writeError).message); }
    finally { setBusy(false); }
  }
  function choose(value:WorkspaceRecord) {
    if (mode==="link") {
      const revision=relations.find(link=>recordKey(link.item)===recordKey(value))?.revision ?? 0;
      void link(value,true,revision);
    } else {
      select(value);
    }
  }
  const rows = (items:Relation[]) => items.map(({item,linked,revision})=><li key={recordKey(item)}>
    <a className="project-context-link" href={item.href}><span>{item.title}</span><ArrowUpRight size={15} aria-hidden="true"/></a>
    {editable && <button type="button" className={linked ? "icon-action" : "crm-secondary"} disabled={busy}
      onClick={()=>void link(item,!linked,revision)} aria-label={linked ? "Remover vínculo com "+item.title : "Restaurar vínculo com "+item.title}>
      {linked ? <X size={15} aria-hidden="true"/> : "Restaurar"}
    </button>}
  </li>);
  const content=<div className="project-context-content">
    {summary.loading && !data && <p role="status">Carregando vínculos…</p>}
    {summary.error && <p role="alert">{summary.error.message} <button className="crm-secondary" type="button" onClick={summary.refresh}>Tentar novamente</button></p>}
    {data && <>
      {active.length ? <ul className="project-context-list">{rows(active)}</ul> :
        <p className="project-muted">{fromProject ? "Vincule registros para reunir o contexto da iniciativa." : "Nenhum projeto vinculado."}</p>}
      {!!data.origins.length && <div><h4>Origem</h4>{data.origins.map(item=><a key={recordKey(item)} className="project-context-link" href={item.href}>
        {item.title}<ArrowUpRight size={15} aria-hidden="true"/></a>)}</div>}
      {!!removed.length && <details><summary>Vínculos removidos</summary><ul className="project-context-list">{rows(removed)}</ul></details>}
      {editable && <div className="project-inline">
        <button className="crm-secondary" type="button" onClick={()=>show("link")}><Link2 size={16} aria-hidden="true"/>
          {fromProject ? "Vincular registro" : "Vincular projeto"}</button>
        {canConvert && <details className="project-action-menu"><summary>Transformar em ação <ChevronDown size={15} aria-hidden="true"/></summary>
          <div>{supported.map(kind=><button className="crm-secondary" type="button" key={kind} onClick={()=>show(kind)}>{actionLabel[kind]}</button>)}</div>
        </details>}
      </div>}
    </>}
    {notice && <p role="status">{notice}</p>}
    {!mode && error && <p role="alert">{error}</p>}
    {mode && <ProjectDialog title={mode==="link" ? fromProject ? "Vincular registro" : "Vincular projeto" : actionLabel[mode]}
      close={()=>setMode(undefined)} busy={busy}>
      {fromProject && <label>Tipo de registro<select value={filter} onChange={event=>setFilter(event.target.value as RecordKind | "")}>
        <option value="">Todos os tipos</option>
        {recordKinds.filter(kind=>kind!=="project").map(kind=><option value={kind} key={kind}>{recordLabels[kind]}</option>)}
      </select></label>}
      <ContextCombobox label={fromProject ? "Buscar pelo título ou referência" : "Buscar projeto"} options={candidates}
        term={term} setTerm={value=>{setTerm(value);select(undefined);}} choose={choose} busy={busy}/>
      {(results.loading || config.loading) && <p role="status">Buscando…</p>}
      {term.trim().length>=2 && !results.loading && !candidates.length && <p>Nenhum registro elegível encontrado.</p>}
      {results.data?.more && <p className="project-muted">Refine a busca para ver outras correspondências.</p>}
      {(error || results.error || config.error) && <p role="alert">{error || results.error?.message || config.error?.message}</p>}
      {selected && config.data?.taskOptions && mode!=="link" && <div className="project-inline">
        <strong>{selected.title}</strong>
        <button type="button" className="crm-primary" disabled={mode==="piece" && !config.data.taskOptions.brand || mode==="experiment" && !config.data.taskOptions.experiment}
          onClick={()=>{
            const options=config.data?.taskOptions;
            if (!options || !data?.item) return;
            setAction({project:{id:options.project,title:options.title,team:options.team},kind:mode,source:data.item});
            setMode(undefined);
          }}>Continuar</button>
        {(mode==="piece" && !config.data.taskOptions.brand || mode==="experiment" && !config.data.taskOptions.experiment) &&
          <small>Seu acesso atual ao módulo de destino não permite esta ação.</small>}
      </div>}
    </ProjectDialog>}
    {action && <ActionDialog {...action} close={()=>setAction(undefined)} saved={item=>{
      setAction(undefined);summary.refresh();onChange?.();window.location.assign(item.href + (item.kind==="piece" ? "&retomar=1" : ""));
    }}/>}
  </div>;
  return embedded ? content : <details open={open} onToggle={event=>setOpen(event.currentTarget.open)} className="project-context-panel">
    <summary><Link2 size={18} aria-hidden="true"/> Espaço de contexto</summary>
    {content}
  </details>;
}

export function ActionDialog({kind,project,source,me,close,saved}:{
  kind:ActionKind;project:ProjectForAction;source?:WorkspaceRecord;me?:string;close:()=>void;saved:(item:WorkspaceRecord)=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const pending=useRef<{id:string;signature:string} | undefined>(undefined);
  const formLabel=useId();
  const formRef=useRef<HTMLFormElement>(null);
  function fillModel(values:Record<string,string>){
    for(const [name,value] of Object.entries(values)){
      const field=formRef.current?.elements.namedItem(name);
      if((field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) && !field.value.trim())field.value=value;
    }
  }
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo", year:"numeric", month:"2-digit",day:"2-digit"}).format(new Date());

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form=new FormData(event.currentTarget);
    const {title,...fields}=Object.fromEntries(form);
    const lines=(value:FormDataEntryValue | undefined,limit=40)=>String(value ?? "").split("\n").map(text=>text.trim()).filter(Boolean).slice(0,limit);
    const input={project:project.id,kind,title,source:source && sourceRef(source),...fields};
    const payload = kind==="task" ? {...input,estimate:fields.estimate ? Math.round(Number(fields.estimate)*60) : null,
      checklist:lines(fields.checklist,30)} : kind==="plan" ? {...input,steps:lines(fields.steps)} : input;
    const signature=JSON.stringify(payload);
    if (pending.current?.signature!==signature) pending.current={id:crypto.randomUUID(),signature};
    const id=pending.current.id;
    const checklist=kind==="task" ? lines(fields.checklist,30).map((text,index)=>({
      text,done:false,id:id.slice(0,24)+String(index+1).padStart(12,"0"),
    })) : undefined;
    setBusy(true);setError("");
    try {
      saved(await writeWorkspace<WorkspaceRecord>("/api/projetos/acoes",{...payload,id,checklist},writeError));
    } catch(problem) { setError(workspaceError(problem,writeError).message); }
    finally { setBusy(false); }
  }
  return <ProjectDialog title={actionLabel[kind]} close={close} busy={busy} drawer={kind==="task"}>
    <p className="project-muted" id={formLabel}>{project.title}{source && " · Origem: "+source.title}</p>
    {source && <p>Revise os campos antes de salvar. O destino segue as permissões do módulo em que será criado.</p>}
    <form ref={formRef} onSubmit={submit} className="project-form" aria-describedby={formLabel}>
      <label>Título<input name="title" required maxLength={240} defaultValue={source?.title ?? ""}/></label>
      {kind==="task" && <>
        <TemplateApply kind="checklist" apply={model=>fillModel({checklist:model.items.join("\n")})}/>
        <div className="project-form-grid">
          <label>Responsável<select name="owner" required defaultValue={me || project.team[0]?.id}>
            {project.team.map(person=><option value={person.id} key={person.id}>{person.name}</option>)}
          </select></label>
          <label>Prazo<input type="date" name="due"/></label>
          <label>Prioridade<select name="priority" defaultValue="Média"><option>Baixa</option><option>Média</option><option>Alta</option></select></label>
          <label>Esforço estimado em horas<input type="number" name="estimate" step="0.25" min={0} max={1666}/></label>
        </div>
        <label>Checklist<textarea name="checklist" rows={3} maxLength={7200} placeholder="Um item por linha"/></label>
        <details><summary>Detalhes da tarefa</summary>
          <label>Tipo<select name="category" defaultValue="Solicitação">{taskKinds.map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Descrição<textarea name="description" rows={4} maxLength={6000}/></label>
        </details>
      </>}
      {kind==="note" && <label>Resumo<textarea name="summary" rows={3} maxLength={1200}/></label>}
      {kind==="piece" && <>
        <TemplateApply kind="piece" apply={model=>fillModel({brief:model.description})}/>
        <label>Briefing<textarea name="brief" rows={4} maxLength={6000} required/></label>
        <div className="project-form-grid">
          <label>Canal<select name="channel">{channels.map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Formato<select name="format">{formats.map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Prazo<input type="date" name="due" required defaultValue={today}/></label>
        </div>
      </>}
      {kind==="plan" && <>
        <TemplateApply kind="plan" apply={model=>fillModel({objective:model.description,steps:model.items.join("\n")})}/>
        <label>Objetivo<textarea name="objective" rows={3} required maxLength={6000}/></label>
        <label>Próximos passos<textarea name="steps" rows={4} maxLength={9600} placeholder="Um passo por linha"/></label>
      </>}
      {kind==="experiment" && <>
        <TemplateApply kind="experiment" apply={model=>fillModel({hypothesis:model.description,metric:model.metric})}/>
        <label>Hipótese<textarea name="hypothesis" rows={4} required maxLength={6000}/></label>
        <label>Indicador<input name="metric" maxLength={500} required/></label>
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="project-inline"><button className="crm-primary" disabled={busy}><Plus size={17} aria-hidden="true"/>{busy ? "Salvando…" : actionLabel[kind]}</button>
        <button className="crm-secondary" type="button" onClick={close} disabled={busy}>Cancelar</button></div>
    </form>
  </ProjectDialog>;
}
