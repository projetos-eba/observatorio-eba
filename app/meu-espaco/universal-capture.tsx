"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, Clock, Inbox, Paperclip, Tag, X, Zap } from "lucide-react";
import {
  captureKinds,captureHref,spaceChange,type CaptureInput,type SpaceOptions,
} from "./model";
import {
  attachmentAccept,captureDraftTransaction,CaptureIcon,inboxApi,optionsApi,TagsInput,timestamp,upload,
} from "./client";
import { FormHeading,FormMessage,useWorkspaceDialog } from "../workspace/form-patterns";
import { accessDenied,workspaceError,writeWorkspace } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import "./space.css";

type Draft = Omit<CaptureInput,"attachmentIds"> & { files:{id:string;file:File}[] };
const start = ():Draft => ({id:crypto.randomUUID(),body:"",kind:null,url:"",company:null,tags:[],files:[]});
const fail = "Não foi possível guardar a captura. Tente novamente.";

export function UniversalCapture({close,saved}:{close:()=>void;saved:(id:string)=>void}) {
  const panel = useWorkspaceDialog("#space-capture-text");
  const options=useWorkspaceQuery<SpaceOptions>(optionsApi,"Não foi possível abrir a captura.");
  const [busy,setBusy]=useState(false);
  return <dialog className="hub-dialog space-capture" ref={panel} aria-labelledby="space-capture-title" onCancel={event=>{
    event.preventDefault();if(!busy)close();
  }}>
    <FormHeading id="space-capture-title" icon={Zap} title="Captura universal"
      description="Guarde uma ideia, tarefa, nota, link ou referência." close={close} busy={busy} />
    {options.error && <div className="space-capture-body"><FormMessage>{options.error.message}</FormMessage>
      {accessDenied(options.error) ? <a href="/signin-with-chatgpt">Entrar no HUB</a> :
        <button type="button" className="crm-secondary" onClick={options.refresh}>Tentar novamente</button>}
    </div>}
    {options.data ? <CaptureFields key={options.data.me} options={options.data} busy={busy} setBusy={setBusy} saved={saved}/>
      : !options.error && <p className="space-capture-body" role="status">Abrindo captura…</p>}
  </dialog>;
}

function CaptureFields({options,busy,setBusy,saved}:{options:SpaceOptions;busy:boolean;setBusy:(value:boolean)=>void;saved:(id:string)=>void}) {
  const [draft,setDraft]=useState(start);
  const [state,setState]=useState("");
  const [error,setError]=useState("");
  const [ready,setReady]=useState(false);
  const form=useRef<HTMLFormElement>(null);
  const text=useRef<HTMLTextAreaElement>(null);
  const key="captura:"+options.me;
  useEffect(()=>{
    let active=true;
    void captureDraftTransaction<Draft|undefined>(key,store=>store.get(key),true).then(prior=>{
      if (active&&prior) {setDraft(prior);setState("Rascunho recuperado neste navegador.");}
    }).catch(()=>{if(active)setState("Rascunhos locais indisponíveis.");}).finally(()=>{
      if(active)setReady(true);
    });
    return ()=>{active=false;};
  },[key]);
  useEffect(()=>{if(ready)text.current?.focus({preventScroll:true});},[ready]);

  function change(values:Partial<Draft>) {
    const next={...draft,...values};
    setDraft(next);
    setError("");
    void captureDraftTransaction(key,store=>store.put(next,key))
      .then(()=>setState("Rascunho salvo neste navegador."))
      .catch(()=>setState("Rascunho local indisponível. Mantenha esta janela aberta."));
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy||!ready) return;
    if (!(draft.body.trim()||draft.url.trim()||draft.files.length)) {
      setError("Escreva algo, informe um link ou escolha um arquivo.");
      text.current?.focus();return;
    }
    const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const go=submitter?.value==="open";
    setBusy(true);
    setError("");
    try {
      for (const [index,{id,file}] of draft.files.entries()){
        setState(`Enviando arquivo ${index+1} de ${draft.files.length}…`);
        await upload(id,file);
      }
      setState("Guardando captura…");
      const {files,...input}=draft;
      await writeWorkspace(inboxApi,{...input,attachmentIds:files.map(file=>file.id)},fail);
      await captureDraftTransaction(key,store=>store.delete(key)).catch(()=>{});
      window.dispatchEvent(new Event(spaceChange));
      if(go)location.assign(captureHref(draft.id));
      else saved(draft.id);
    } catch (problem) {
      setError(workspaceError(problem,fail).message);
      setState("");
      setBusy(false);
    }
  }
  return <form ref={form} className="space-capture-form" onSubmit={save} aria-busy={busy} onKeyDown={event=>{
    if (event.key==="Enter"&&(event.metaKey||event.ctrlKey)&&!event.nativeEvent.isComposing) {
      event.preventDefault();form.current?.requestSubmit();
    }
  }}>
    <div className="space-capture-body"><fieldset disabled={busy||!ready}>
      <label htmlFor="space-capture-text">O que está na sua cabeça?</label>
      <textarea ref={text} id="space-capture-text" rows={3} maxLength={12000} placeholder="Escreva aqui para organizar depois…"
        value={draft.body} onChange={e=>change({body:e.target.value})} />
      <div className="space-capture-types" role="group" aria-label="Tipo da captura, opcional">
        {captureKinds.map(kind=><button type="button" key={kind} className="space-pill" aria-pressed={draft.kind===kind}
          onClick={()=>change({kind:draft.kind===kind ? null : kind})}><CaptureIcon kind={kind} />{kind}</button>)}
      </div>
      {draft.kind==="Link" && <label>Link<input type="url" maxLength={2048} placeholder="https://" value={draft.url} onChange={e=>change({url:e.target.value})}/></label>}
      <details className="space-disclosure" open={draft.kind==="Link" ? undefined : !!draft.url || undefined}>
        <summary><Tag size={17} aria-hidden="true" /> Contexto, tags e anexos</summary>
        {draft.kind!=="Link" && <label>Link <small>opcional</small><input type="url" maxLength={2048} placeholder="https://" value={draft.url} onChange={e=>change({url:e.target.value})}/></label>}
        {!!options.companies.length && <label>Cliente <small>opcional</small>
          <select value={options.companies.some(c=>c.id===draft.company)?draft.company ?? "":""} onChange={e=>change({company:e.target.value||null})}>
            <option value="">Sem cliente</option>{options.companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>}
        <TagsInput tags={draft.tags} suggestions={options.tags} change={tags=>change({tags})}/>
        <label><span><Paperclip size={16} aria-hidden="true" /> Anexos <small>Até 5 arquivos de 15 MB</small></span>
          <input type="file" accept={attachmentAccept} multiple disabled={draft.files.length===5} onChange={event=>{
            const files=Array.from(event.target.files ?? []);
            event.target.value="";
            if(files.length+draft.files.length>5 || files.some(file=>file.size>15*1024*1024)){setError("Use até 5 arquivos de 15 MB cada.");return;}
            change({files:[...draft.files,...files.map(file=>({id:crypto.randomUUID(),file}))]});
          }}/></label>
        {draft.files.length>0 && <ul className="space-files">{draft.files.map(({id,file})=><li key={id}><button type="button" className="space-pill"
          aria-label={"Remover "+file.name} onClick={()=>change({files:draft.files.filter(f=>f.id!==id)})}>{file.name}<X size={16} aria-hidden="true"/></button></li>)}</ul>}
      </details>
      {options.recent.length>0 && <details className="space-disclosure"><summary><Clock size={17} aria-hidden="true" /> Últimas capturas</summary>
        <ul className="space-recent">{options.recent.map(item=><li key={item.id}><a href={captureHref(item.id)}>{item.title}</a><small>{timestamp(item.created)}</small></li>)}</ul>
      </details>}
      <details className="space-disclosure"><summary>Atalho de captura</summary>
        <label className="space-check"><input type="checkbox" defaultChecked={shortcutEnabled(options.me)}
          onChange={event=>{try {localStorage.setItem("hub:captura-atalho:"+options.me,String(event.target.checked));} catch {setError("Não foi possível atualizar o atalho.");}}}/>
          Usar ⌘/Ctrl + Shift + Enter neste navegador</label>
      </details>
    </fieldset></div>
    <footer className="space-capture-footer">
      {!!error && <FormMessage>{error}</FormMessage>}
      <p className={state?"":"sr-only"} role="status">{state}</p>
      <div className="space-inline">
        <button className="hub-capture-button space-grow" disabled={busy||!ready}><Inbox size={20} aria-hidden="true"/>Guardar na caixa de entrada</button>
        <button className="crm-secondary" disabled={busy||!ready} value="open">Guardar e abrir<ArrowUpRight size={16} aria-hidden="true"/></button>
      </div>
      <small>⌘/Ctrl + Enter para guardar · Esc para fechar</small>
    </footer>
  </form>;
}

export function shortcutEnabled(member:string) {
  try {return localStorage.getItem("hub:captura-atalho:"+member)!=="false";} catch {return true;}
}
