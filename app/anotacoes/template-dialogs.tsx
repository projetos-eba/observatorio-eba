"use client";

import { useState, type FormEvent } from "react";
import { BookOpen } from "lucide-react";
import { FormHeading, useWorkspaceDialog } from "../workspace/form-patterns";
import { useWorkspaceQuery } from "../workspace/use-query";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { templatesApi, templateStructure, type NoteTemplate } from "../meu-espaco/note-templates";
import type { NoteDocument } from "../meu-espaco/model";

const errorText="Não foi possível salvar o modelo.";

export function SaveTemplate({ document, close }: { document:NoteDocument; close:()=>void }){
  const panel=useWorkspaceDialog("#save-template-title");
  const [id]=useState(()=>crypto.randomUUID());
  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError("");
    try{await writeWorkspace(templatesApi,{action:"create",id,name,structure:templateStructure(document)},errorText);setSaved(true);}
    catch(problem){setError(workspaceError(problem,errorText).message);}
    finally{setBusy(false);}
  }
  return <dialog ref={panel} className="hub-dialog" aria-labelledby="save-template-title" onCancel={event=>{event.preventDefault();if(!busy)close();}}>
    <FormHeading id="save-template-title" title="Salvar como modelo" icon={BookOpen} description="Guarde a estrutura desta anotação como um modelo privado." close={close} busy={busy}/>
    {saved ? <div className="space-inline"><p role="status">Modelo salvo.</p><button type="button" className="crm-primary" onClick={close}>Concluir</button></div>
      : <form className="delivery-form" onSubmit={save}>
        <label>Nome do modelo<input value={name} onChange={event=>setName(event.target.value)} maxLength={72} required disabled={busy}/></label>
        {error&&<p role="alert">{error}</p>}
        <button className="crm-primary" disabled={busy||!name.trim()}>Salvar modelo</button>
      </form>}
  </dialog>;
}

export function PersonalTemplates({ openTemplate, close }: { openTemplate:(id:string)=>void; close:()=>void }){
  const panel=useWorkspaceDialog("#personal-templates-title");
  const query=useWorkspaceQuery<{items:NoteTemplate[]}>(templatesApi,"Não foi possível carregar seus modelos.");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [editing,setEditing]=useState<{id:string;name:string}>();
  const [removing,setRemoving]=useState<NoteTemplate>();
  async function apply(action:"rename"|"delete",id:string,name?:string){
    if(busy)return;
    setBusy(true);setError("");
    try{await writeWorkspace(templatesApi,{action,id,...(name===undefined ? {} : {name})},errorText);setEditing(undefined);setRemoving(undefined);query.refresh();}
    catch(problem){setError(workspaceError(problem,errorText).message);}
    finally{setBusy(false);}
  }
  return <dialog ref={panel} className="hub-dialog" aria-labelledby="personal-templates-title" onCancel={event=>{event.preventDefault();if(!busy)close();}}>
    <FormHeading id="personal-templates-title" title="Meus modelos" icon={BookOpen} close={close} busy={busy}/>
    {query.loading&&<p role="status">Carregando modelos…</p>}
    {(error||query.error)&&<p role="alert">{error||query.error?.message} {query.error&&<button type="button" onClick={query.refresh}>Tentar novamente</button>}</p>}
    {query.data?.items.length===0&&<p>Use “Salvar como modelo” em uma anotação para começar.</p>}
    <ul className="workspace-personal-templates">{query.data?.items.map(item=><li key={item.id}>
      {editing?.id===item.id
        ? <form className="delivery-form" onSubmit={event=>{event.preventDefault();void apply("rename",item.id,editing.name);}}>
          <label>Novo nome<input required maxLength={72} value={editing.name} onChange={event=>setEditing({id:item.id,name:event.target.value})}/></label>
          <button className="crm-primary" disabled={busy||!editing.name.trim()}>Salvar nome</button>
          <button type="button" className="crm-secondary" onClick={()=>setEditing(undefined)}>Cancelar</button>
        </form>
        : removing?.id===item.id
          ? <div className="space-inline"><p>Remover o modelo “{item.name}”?</p>
            <button type="button" className="crm-secondary" disabled={busy} onClick={()=>void apply("delete",item.id)}>Remover modelo</button>
            <button type="button" className="crm-secondary" disabled={busy} onClick={()=>setRemoving(undefined)}>Cancelar</button></div>
          : <div className="space-inline"><b className="space-grow">{item.name}</b>
            <button type="button" className="crm-primary" disabled={busy} onClick={()=>openTemplate(item.id)} aria-label={"Usar "+item.name}>Usar</button>
            <button type="button" className="crm-secondary" disabled={busy} onClick={()=>{setRemoving(undefined);setEditing(item);}} aria-label={"Renomear "+item.name}>Renomear</button>
            <button type="button" className="crm-secondary" disabled={busy} onClick={()=>{setEditing(undefined);setRemoving(item);}} aria-label={"Remover "+item.name}>Remover</button></div>}
    </li>)}</ul>
  </dialog>;
}
