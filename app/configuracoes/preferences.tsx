"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, BookOpen, Check, Compass, RotateCcw } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { CaptureButton } from "../workspace/capture";
import { writeWorkspace } from "../workspace/http";
import { defaults,densityOptions,destinations,noticeKinds,setupApi,setupChanged,type Destination,type Role,type Setup,type SetupView } from "./model";

export function useSetupWriter(data:SetupView,refresh:()=>void){
  const command=useRef<{signature:string;id:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [saved,setSaved]=useState(false);
  async function save(value:Setup){
    if(busy)return;
    const signature=JSON.stringify({value,revision:data.revision});
    if(command.current?.signature!==signature)command.current={signature,id:crypto.randomUUID()};
    setBusy(true);
    setError("");
    setSaved(false);
    try{
      await writeWorkspace(setupApi,{action:"preferences",value,revision:data.revision,command:command.current.id},
        "Não foi possível salvar as preferências.");
      setSaved(true);
      window.dispatchEvent(new Event(setupChanged));
      refresh();
    }catch(problem){setError((problem as Error).message);}
    finally{setBusy(false);}
  }
  return {save,busy,error,saved};
}

export function Preferences({data,refresh}:{data:SetupView;refresh:()=>void}){
  const {save,busy,error,saved}=useSetupWriter(data,refresh);
  const choices=destinations.filter(row=>data.destinations.includes(row.id));
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    void save({...data.value, density:fields.get("density") as Setup["density"], start:fields.get("start") as Destination,
      shortcuts:fields.getAll("shortcuts") as Setup["shortcuts"], notices:fields.getAll("notices") as Setup["notices"]});
  }
  return <AccentSurface tone="quiet" className="p14-panel">
    <h2>Preferências pessoais</h2><p>Escolha como o HUB abre e o que aparece nos seus atalhos e avisos.</p>
    <form className="p14-form" onSubmit={submit} key={data.revision}>
      <div className="p14-fields">
        <label>Página inicial<select name="start" defaultValue={data.value.start}>{choices.map(row=><option key={row.id} value={row.id}>{row.label}</option>)}</select></label>
        <label>Densidade<select name="density" defaultValue={data.value.density}>{densityOptions.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Tema disponível<select defaultValue={data.value.theme}><option>Adaptive Lime</option></select></label>
      </div>
      <fieldset><legend>Atalhos em Hoje</legend><p>Escolha até cinco ou deixe em branco para usar os atalhos padrão.</p><div className="p14-options">
        {choices.map(row=><label className="p14-check" key={row.id}><input type="checkbox" name="shortcuts" value={row.id} defaultChecked={data.value.shortcuts.includes(row.id)}/>{row.label}</label>)}
      </div></fieldset>
      <fieldset><legend>Tipos de aviso no HUB</legend><div className="p14-options">
        {noticeKinds.map(row=><label className="p14-check" key={row.id}><input type="checkbox" name="notices" value={row.id} defaultChecked={data.value.notices.includes(row.id)}/>{row.label}</label>)}
      </div></fieldset>
      {error && <p className="crm-error" role="alert">{error}</p>}
      {saved && <p role="status">Preferências salvas.</p>}
      <div className="p14-actions">
        <button type="button" className="crm-secondary" disabled={busy} onClick={()=>void save({...defaults,role:data.value.role,guide:data.value.guide})}>
          <RotateCcw size={16}/>Restaurar padrões</button>
        <button className="crm-primary" disabled={busy}>{busy?"Salvando…":"Salvar preferências"}</button>
      </div>
    </form>
  </AccentSurface>;
}

export function Onboarding({data,refresh,settings=false}:{data:SetupView;refresh:()=>void;settings?:boolean}){
  const {save,busy,error}=useSetupWriter(data,refresh);
  const title=useRef<HTMLHeadingElement>(null);
  const [expanded,setExpanded]=useState(settings);
  const done=data.steps.filter(step=>step.done).length;
  const complete=done>0 && done===data.steps.length;
  const next=data.steps.find(step=>!step.done);
  useEffect(()=>{
    if(window.location.hash==="#primeiros-passos")title.current?.focus();
  },[]);
  if(!settings && data.value.guide==="paused")return <a className="p14-subtle-link" href="/configuracoes?vista=guia"><Compass size={16}/>Retomar primeiros passos</a>;
  return <AccentSurface tone="quiet" className="p14-panel p14-onboarding" id="primeiros-passos" aria-labelledby="p14-guide-title">
    <header className="p14-panel-heading">
      <span className="p14-icon"><Compass size={24}/></span>
      <div><h2 id="p14-guide-title" tabIndex={-1} ref={title}>Primeiros passos no HUB</h2>
        <p>{complete ? "Você concluiu o guia deste papel." : "Aprenda fazendo uma atividade do seu dia a dia."}</p></div>
      <span className="p14-badge" data-tone={complete ? "ok" : "neutral"}>{done} de {data.steps.length} concluídas</span>
    </header>
    {data.value.guide==="active" && next && <div className="p14-guide-next">
      <div><strong>{next.title}</strong><p>{next.description}</p></div>
      {next.id==="capture" ? <CaptureButton label="Capturar ideia"/> :
        <a className="crm-primary" href={next.href}>Abrir atividade <ArrowRight size={17}/></a>}
    </div>}
    {settings || expanded ? <>
      <label className="p14-role">Papel do guia<select value={data.value.role} disabled={busy} onChange={e=>void save({...data.value,role:e.target.value as Role})}>
        {data.roles.map(role=><option key={role}>{role}</option>)}</select></label>
      <ol className="p14-step-list">{data.steps.map(step=><li key={step.id}>
        <span className="p14-icon"><Check className={step.done?"":"p14-unfinished"} size={18}/></span>
        <div><strong>{step.title}</strong><small>{step.done?"Concluída":step.description}</small></div>
        <a className="p14-subtle-link" aria-label={step.title} href={step.href}>Abrir <ArrowRight size={16}/></a>
      </li>)}</ol>
    </> : <button type="button" className="p14-subtle-link" aria-expanded={false} onClick={()=>setExpanded(true)}><BookOpen size={16}/>Ver atividades e mudar papel</button>}
    <div className="p14-actions">
      {data.value.guide==="active" ?
        <button type="button" className="crm-secondary" disabled={busy} onClick={()=>void save({...data.value,guide:"paused"})}>Pular por agora</button> :
        <button type="button" className="crm-primary" disabled={busy} onClick={()=>void save({...data.value,guide:"active"})}>Retomar guia</button>}
    </div>
    {error && <p className="crm-error" role="alert">{error}</p>}
  </AccentSurface>;
}
