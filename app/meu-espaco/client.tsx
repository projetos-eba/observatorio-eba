"use client";

import { ContextPanel } from "../projetos/context-panel";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { FileText, Headphones, Link2, Zap, Lightbulb, SquareCheck, Layers3, X } from "lucide-react";
import { attachmentHref, fold, spaceDate, type Attachment } from "./model";
import { requestWorkspace } from "../workspace/http";

export const icons = { Ideia:Lightbulb, Tarefa:SquareCheck, Nota:FileText, Link:Link2, Referência:Layers3 };
export const inboxApi = "/api/caixa-de-entrada";
export const notesApi = "/api/anotacoes";
export const optionsApi = inboxApi + "?opcoes=1";
export const attachmentAccept = ".jpg,.jpeg,.png,.webp,.pdf,.mp3,.m4a";
export const upload = (id:string,file:File) => requestWorkspace<Attachment>(
  attachmentHref(id) + "&" + new URLSearchParams({nome:file.name}), "Não foi possível enviar o arquivo.",
  { method:"PUT",body:file },
);
const notifyLocation = (listener: () => void) => {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
};

export function useSpaceSearch() {
  return useSyncExternalStore(notifyLocation, () => window.location.search, () => "");
}

const wideSpace = "(min-width: 1121px)";
const notifyWidth = (listener: () => void) => {
  const query = window.matchMedia(wideSpace);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

export function useWideSpace() {
  return useSyncExternalStore(notifyWidth, () => window.matchMedia(wideSpace).matches, () => false);
}

export function timestamp(value:string) {
  return spaceDate.format(new Date(value));
}
export function CaptureIcon({kind}:{kind:keyof typeof icons | null}) {
  const Icon = kind ? icons[kind] : Zap;
  return <Icon aria-hidden="true" size={22} />;
}
export function Attachments({files,context}:{files:Attachment[];context?:string}) {
  if (!files.length) return null;
  return <ul className="space-files">{files.map(file=>{
    const Icon = file.mime.startsWith("audio") ? Headphones : FileText;
    return <li key={file.id}><a className="space-pill" href={attachmentHref(file.id)+"&baixar=1"}><Icon size={16} aria-hidden="true" />
      {file.name}<small>{(file.size / 1024).toLocaleString("pt-BR",{maximumFractionDigits:0})} KB</small></a>
      {context && <ContextPanel record={{kind:"file",id:file.id,scope:context}}/>}
    </li>;
  })}</ul>;
}
export function TagChips({tags}:{tags:string[]}) {
  return <ul className="space-tags">{tags.map(tag=><li key={tag} className="space-pill">{tag}</li>)}</ul>;
}
export function TagsInput({tags,change,suggestions=[]}:{tags:string[];change:(tags:string[])=>void;suggestions?:string[]}) {
  const [tag,setTag]=useState("");
  function add(value:string) {
    const clean=value.trim();
    if (!clean || tags.length===12 || tags.some(t=>fold(t)===fold(clean))) return;
    change([...tags,clean]);
    setTag("");
  }
  return <div className="space-tag-editor">
    {(tags.length > 0 || suggestions.length > 0) && <ul className="space-tags">
      {tags.map(t=><li key={t}><button className="space-pill" type="button" aria-label={"Remover tag " + t}
        onClick={()=>change(tags.filter(x=>x!==t))}>{t}<X size={14} aria-hidden="true" /></button></li>)}
      {suggestions.filter(t=>!tags.some(x=>fold(x)===fold(t))).map(t=><li key={t}>
        <button type="button" className="space-pill" disabled={tags.length===12} onClick={()=>add(t)}>{t}</button>
      </li>)}
    </ul>}
    <div className="space-inline"><label className="space-grow">Nova tag<input value={tag} maxLength={32} onChange={e=>setTag(e.target.value)}
      onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing){e.preventDefault();add(tag);}}} /></label>
      <button type="button" className="crm-secondary" disabled={!tag.trim()||tags.length===12} onClick={()=>add(tag)}>Adicionar tag</button>
    </div>
  </div>;
}
export function RequestState({loading,error,retry,children}:{loading:boolean;error?:Error;retry:()=>void;children:ReactNode}) {
  if (error) return <div className="space-state" role="alert"><p>{error.message}</p><button className="crm-secondary" onClick={retry}>Tentar novamente</button></div>;
  if (loading) return <p className="space-state" role="status">Carregando…</p>;
  return children;
}

export async function captureDraftTransaction<T>(key:string, operation:(store:IDBObjectStore)=>IDBRequest<T>, readOnly=false) {
  return new Promise<T>((resolve,reject)=>{
    const open = indexedDB.open("hub-meu-espaco",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("capturas");
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const transaction=db.transaction("capturas",readOnly?"readonly":"readwrite");
      const request=operation(transaction.objectStore("capturas"));
      transaction.oncomplete=()=>{db.close();resolve(request.result);};
      transaction.onabort=()=>{db.close();reject(transaction.error);};
    };
  });
}
