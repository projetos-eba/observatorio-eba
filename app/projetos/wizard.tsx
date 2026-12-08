"use client";

import { useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Info, Plus, Trash2 } from "lucide-react";
import { Popover } from "radix-ui";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { ProjectDialog } from "./context-panel";
import { categories, projectHref, templates, type ProjectDetail, type ProjectDocument, type ProjectList, type Template } from "./model";

const steps=["Objetivo","Tipo e modelo","Entregas","Organização"];
const failure="Não foi possível salvar o projeto.";

export function ProjectWizard({ options, project, returnQuery, close, saved }:{
  options:ProjectList;project?:ProjectDetail;returnQuery:string;close:()=>void;saved:()=>void;
}) {
  const [id]=useState(()=>project?.id ?? crypto.randomUUID());
  const [revision,setRevision]=useState(project?.revision ?? 0);
  const [step,setStep]=useState(project?.status==="Rascunho" ? project.document.step : 0);
  const objectiveId=useId();
  const [template,setTemplate]=useState<Template>("Em branco");
  const [delivery,setDelivery]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const heading=useRef<HTMLHeadingElement>(null);
  const pending=useRef<{command:string;signature:string} | undefined>(undefined);
  const [draft,setDraft]=useState<ProjectDocument>(()=>project?.document ?? {
    title:"",objective:"",type:"interno",category:"Outro",company:"",owner:options.me,due:"",
    step:0,members:[],deliveries:[],
  });
  const editing=!!project && project.status!=="Rascunho";
  const patch=(next:Partial<ProjectDocument>)=>setDraft(prior=>({...prior,...next}));
  function applyTemplate(value:Template) {
    setTemplate(value);
    if (value==="Em branco") return;
    setDraft(prior=>({...prior,category:value,deliveries:[...prior.deliveries,...templates[value]
      .filter(title=>!prior.deliveries.some(item=>item.title===title)).map(title=>({id:crypto.randomUUID(),title,due:"",done:false}))]}));
  }
  function go(index:number) {
    setStep(index);setError("");
    requestAnimationFrame(()=>heading.current?.focus());
  }
  async function save(activate:boolean) {
    if (busy) return;
    if (activate && draft.type==="cliente" && !draft.company) {setError("Selecione a conta do cliente.");return;}
    const document={...draft,step};
    const values={id,revision,action:"save",document,activate};
    const signature=JSON.stringify(values);
    if (pending.current?.signature!==signature) pending.current={signature,command:crypto.randomUUID()};
    setBusy(true);setError("");setNotice("");
    try {
      await writeWorkspace("/api/projetos",{...values,command:pending.current.command},failure);
      setRevision(value=>value+1);
      if (activate || editing || !project) {
        window.location.assign(projectHref(id)+returnQuery);
      } else {
        setNotice("Rascunho salvo.");
        saved();
      }
    } catch(problem) {setError(workspaceError(problem,failure).message);}
    finally {setBusy(false);}
  }

  return <ProjectDialog title={editing ? "Editar projeto" : "Novo projeto"} close={close} busy={busy}>
    <ol className="project-steps">
      {steps.map((label,index)=><li key={label}><button className="crm-secondary" aria-current={step===index ? "step" : undefined}
        disabled={busy} type="button" onClick={()=>go(index)}><span>{index+1}</span> {label}</button></li>)}
    </ol>
    <form className="project-form" onSubmit={event=>{event.preventDefault();if(step<3)go(step+1);else void save(!editing);}}>
      <h3 tabIndex={-1} ref={heading}>{steps[step]}</h3>
      {step===0 && <>
        <label>Nome do projeto<input maxLength={240} value={draft.title} onChange={event=>patch({title:event.target.value})}/></label>
        <div className="project-objective-field">
          <div className="project-objective-label">
            <label htmlFor={objectiveId}>Objetivo</label>
            <Popover.Root>
              <Popover.Trigger type="button" className="project-info-button" aria-label="Como definir o objetivo do projeto">
                <Info size={17} aria-hidden="true"/>
              </Popover.Trigger>
              <Popover.Content className="project-info-popover" aria-label="Sobre o objetivo do projeto"
                side="top" sideOffset={6} collisionPadding={12} onOpenAutoFocus={event=>event.preventDefault()}>
                Descreva o resultado que o projeto deve alcançar, para quem e em que prazo. Use uma meta mensurável quando fizer sentido.
              </Popover.Content>
            </Popover.Root>
          </div>
          <textarea id={objectiveId} rows={4} maxLength={6000}
            placeholder="Ex.: Lançar a nova página de serviços até 30 de abril para aumentar os pedidos de orçamento."
            value={draft.objective} onChange={event=>patch({objective:event.target.value})}/>
        </div>
      </>}
      {step===1 && <>
        <div className="project-form-grid">
          <label>Tipo<select value={draft.type} disabled={editing} onChange={event=>patch({type:event.target.value as ProjectDocument["type"],company:""})}>
            <option value="interno">Interno</option><option value="cliente">De cliente</option>
          </select></label>
          <label>Categoria<select value={draft.category} onChange={event=>patch({category:event.target.value as ProjectDocument["category"]})}>
            {categories.map(item=><option key={item}>{item}</option>)}</select></label>
        </div>
        {draft.type==="cliente" && <label>Cliente<select value={draft.company} disabled={editing} onChange={event=>patch({company:event.target.value})}>
          <option value="">Selecione a conta</option>{options.accounts.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
        {!editing && <label>Modelo<select value={template} onChange={event=>applyTemplate(event.target.value as Template)}>
          {Object.keys(templates).map(item=><option key={item}>{item}</option>)}
        </select></label>}
      </>}
      {step===2 && <>
        <ul className="project-wizard-deliveries">
          {draft.deliveries.map(item=><li key={item.id}>
            <input aria-label="Nome da entrega" maxLength={240} value={item.title} onChange={event=>
              patch({deliveries:draft.deliveries.map(value=>value.id===item.id ? {...value,title:event.target.value} : value)})}/>
            <input aria-label={"Prazo de "+item.title} type="date" value={item.due} onChange={event=>
              patch({deliveries:draft.deliveries.map(value=>value.id===item.id ? {...value,due:event.target.value} : value)})}/>
            <button className="icon-action" type="button" aria-label={"Remover entrega "+item.title} onClick={()=>
              patch({deliveries:draft.deliveries.filter(value=>value.id!==item.id)})}><Trash2 size={17} aria-hidden="true"/></button>
          </li>)}
        </ul>
        <div className="project-inline">
          <input placeholder="Nome da nova entrega" aria-label="Nova entrega" maxLength={240} value={delivery}
            onChange={event=>setDelivery(event.target.value)} onKeyDown={event=>{if(event.key==="Enter") event.preventDefault();}}/>
          <button className="crm-secondary" type="button" disabled={!delivery.trim()} onClick={()=>{
            patch({deliveries:[...draft.deliveries,{id:crypto.randomUUID(),title:delivery.trim(),due:"",done:false}]});setDelivery("");
          }}><Plus size={17} aria-hidden="true"/> Adicionar entrega</button>
        </div>
      </>}
      {step===3 && <>
        <div className="project-form-grid">
          <label>Prazo do projeto<input type="date" value={draft.due} onChange={event=>patch({due:event.target.value})}/></label>
          <label>Responsável<select value={draft.owner} onChange={event=>patch({owner:event.target.value})}>
            {options.members.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}
          </select></label>
        </div>
        <fieldset className="project-team-picker"><legend>Equipe do projeto</legend>
          {options.members.filter(item=>item.id!==draft.owner).map(item=><label key={item.id}>
            <input type="checkbox" checked={draft.members.includes(item.id)} onChange={event=>
              patch({members:event.target.checked ? [...draft.members,item.id] : draft.members.filter(value=>value!==item.id)})}/>
            {item.name}
          </label>)}
          {!options.members.some(item=>item.id!==draft.owner) && <p>Somente o responsável está disponível neste workspace.</p>}
        </fieldset>
      </>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="project-wizard-buttons">
        <div className="project-inline">
          {step>0 && <button className="crm-secondary" type="button" disabled={busy} onClick={()=>go(step-1)}><ArrowLeft size={16} aria-hidden="true"/> Voltar</button>}
          <button className="crm-secondary" type="button" disabled={busy} onClick={()=>void save(false)}>
            {editing ? "Salvar alterações" : "Salvar rascunho"}
          </button>
        </div>
        <button className="crm-primary" disabled={busy}>{busy ? "Salvando…" : step<3 ? "Avançar" : editing ? "Salvar projeto" : "Ativar projeto"}<ArrowRight size={17} aria-hidden="true"/></button>
      </div>
    </form>
  </ProjectDialog>;
}
