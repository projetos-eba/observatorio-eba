"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, ClipboardList, FileText, Handshake, Inbox, Layers, FlaskConical, Paperclip, Search, UsersRound, Video, X, Zap } from "lucide-react";
import { normalize } from "../crm/model";
import { UniversalCapture } from "../meu-espaco/universal-capture";
import { requestWorkspace, workspaceError } from "./http";
import { RecordActions, recordFavoriteChanged } from "./record-actions";
import { recordKey, globalRecordKinds, recordLabels, type RecordGroup, type RecordKind, type RecoveryLists, type WorkspaceRecord } from "./records";
import "./command.css";

type LegacyResult = { id: string; title: string; detail: string | null; kind: string; href: string };
type SearchData = { groups?: RecordGroup[]; clients?: LegacyResult[]; recovery?: RecoveryLists };
const icons = { note:FileText,capture:Inbox,client:UsersRound,deal:Handshake,decision:Layers,piece:Video,material:BookOpen,task:ClipboardList,project:Layers,file:Paperclip,plan:ClipboardList,pico:ClipboardList,experiment:FlaskConical };
const links = [
  ["Criar oportunidade", "/crm?acao=nova"], ["Registrar decisão", ""], ["Hoje", "/"],
  ["Caixa de entrada", "/caixa-de-entrada"], ["Anotações", "/anotacoes"], ["Projetos", "/projetos"], ["CRM comercial", "/crm"],
  ["Clientes", "/carteira?vista=contas"], ["Hub de Conteúdo", "/conteudo"], ["Biblioteca Criativa", "/conteudo?vista=biblioteca"],
  ["Radar de novidades", "/radar/fontes"], ["Integrações", "/integracoes"], ["Execução", "/execucao"],
  ["Performance", "/performance"], ["Memória de experimentos", "/experimentos"],
];

export function CommandButton({ compact = false }: { compact?: boolean }) {
  return <button type="button" className={compact ? "crm-secondary workspace-command" : "crm-search workspace-search workspace-command"}
    aria-haspopup="dialog" aria-controls="workspace-command" aria-keyshortcuts="Meta+K Control+K" onClick={() => window.dispatchEvent(new Event("eba:command"))}>
    <Search size={17} aria-hidden="true" /><span>{compact ? "Buscar" : "Buscar no HUB EBA"}</span><kbd>⌘K</kbd>
  </button>;
}

export function WorkspaceCommand() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const launcher = useRef<HTMLElement | null>(null);
  const capturing = useRef(false);
  const [capture,setCapture] = useState(false);
  const [open,setOpen] = useState(false);
  const [choosing,setChoosing] = useState(false);
  const [term,setTerm] = useState("");
  const [type,setType] = useState<RecordKind | "">("");
  const [selection,setSelection] = useState("");
  const [previewOpen,setPreviewOpen] = useState(false);
  const [state,setState] = useState<{key:string;data?:SearchData;error?:string;status?:number}>();
  const [attempt,setAttempt] = useState(0);
  const search = term.trim();
  const key = JSON.stringify([choosing,type,search]);
  const visible = state?.key===key ? state : undefined;
  const needsRequest = open && (choosing || search.length !== 1);
  const data = visible?.data;
  const actions = choosing ? [] : links.filter(([title])=>normalize(title).includes(normalize(search)));
  const records = data?.groups?.flatMap(group=>group.items) ?? [...(data?.recovery?.favorites ?? []),...(data?.recovery?.recent ?? [])];
  const selected = records.find(item=>recordKey(item)===selection) ?? records[0];

  useEffect(()=>{
    const show = () => {
      if (document.querySelector("dialog[open]") && !dialog.current?.open) return;
      if (!dialog.current?.open) {
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.current?.showModal();
        setOpen(true);
      }
      input.current?.focus();
    };
    const shortcut = (event:KeyboardEvent) => {
      if (!event.defaultPrevented && !event.isComposing && !event.repeat && !event.altKey &&
        (event.metaKey || event.ctrlKey) && event.key.toLowerCase()==="k") {
        event.preventDefault();
        show();
      }
    };
    const refresh = () => setAttempt(current=>current+1);
    window.addEventListener("eba:command",show);
    window.addEventListener("keydown",shortcut);
    window.addEventListener(recordFavoriteChanged,refresh);
    return ()=>{
      window.removeEventListener("eba:command",show);
      window.removeEventListener("keydown",shortcut);
      window.removeEventListener(recordFavoriteChanged,refresh);
    };
  },[]);

  useEffect(()=>{
    if (!needsRequest) return;
    const abort = new AbortController();
    const timer = window.setTimeout(async()=>{
      try {
        const init = {signal:abort.signal};
        const failure = "A busca está indisponível.";
        const params = new URLSearchParams({q:search,tipo:choosing ? "clientes" : type});
        const result = choosing
          ? {clients:(await requestWorkspace<{results:LegacyResult[]}>("/api/busca?"+params,failure,init)).results}
          : search ? {groups:(await requestWorkspace<{groups:RecordGroup[]}>("/api/busca?modo=global&"+params,failure,init)).groups}
          : {recovery:await requestWorkspace<RecoveryLists>("/api/atalhos",failure,init)};
        if (!abort.signal.aborted) setState({key,data:result});
      } catch(problem) {
        const error = workspaceError(problem,"A busca está indisponível.");
        if (!abort.signal.aborted) setState({key,error:error.message,status:error.status});
      }
    }, search && !choosing ? 180 : 0);
    return ()=>{clearTimeout(timer);abort.abort();};
  },[needsRequest,key,choosing,search,type,attempt]);

  function resetSelection() {
    setSelection("");
    setPreviewOpen(false);
    if (list.current) list.current.scrollTop=0;
  }
  function closePreview() {
    setPreviewOpen(false);
    requestAnimationFrame(()=>launcher.current?.focus({preventScroll:true}));
  }
  function launchCapture() {
    capturing.current=true;
    dialog.current?.close();
    setCapture(true);
  }
  function resumeSearch() {
    setCapture(false);
    requestAnimationFrame(()=>{
      capturing.current=false;
      dialog.current?.showModal();
      setOpen(true);
      setAttempt(current=>current+1);
      input.current?.focus({preventScroll:true});
    });
  }
  function group(title:string,items:WorkspaceRecord[],more=false) {
    return items.length>0 && <section className="workspace-search-group" aria-label={title}>
      <h3>{title}{more && <small> · {items.length} exibidos</small>}</h3>
      <ul>{items.map(item=>{
        const itemKey=recordKey(item);
        const Icon=icons[item.kind];
        return <li key={itemKey}><button type="button" data-search-item aria-controls="workspace-search-preview" data-active={selected && itemKey===recordKey(selected)}
          onFocus={()=>{if(!previewOpen)setSelection(itemKey);}}
          onClick={event=>{
            launcher.current=event.currentTarget;
            setSelection(itemKey);
            setPreviewOpen(true);
            requestAnimationFrame(()=>preview.current?.focus());
          }}>
          <span className="workspace-search-icon"><Icon size={18} aria-hidden="true"/></span>
          <span><b>{item.title}</b>{item.excerpt && <small>{item.excerpt}</small>}</span>
          <ArrowRight size={16} aria-hidden="true"/>
        </button></li>;
      })}</ul>
    </section>;
  }

  return <>
    <dialog id="workspace-command" ref={dialog} className="workspace-command-dialog" data-legacy={choosing} aria-labelledby="workspace-command-title"
      onCancel={event=>{if(previewOpen && window.matchMedia("(max-width: 720px)").matches){event.preventDefault();closePreview();}}}
      onKeyDown={event=>{
        if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
        const entries=[...event.currentTarget.querySelectorAll<HTMLElement>("[data-search-item]")].filter(entry=>entry.getClientRects().length>0);
        const focused=entries.indexOf(document.activeElement as HTMLElement);
        if(event.key==="Enter" && document.activeElement===input.current && entries[0]){
          event.preventDefault();
          entries[0].click();
        }
        if((event.key==="ArrowDown" || event.key==="ArrowUp") && entries.length && (focused>=0 || document.activeElement===input.current)){
          event.preventDefault();
          const index=event.key==="ArrowDown" ? focused+1 : focused===-1 ? entries.length-1 : focused-1;
          (entries[index]??input.current)?.focus();
        }
      }} onClose={()=>{
        setOpen(false);
        if(capturing.current)return;
        setChoosing(false);setTerm("");setType("");setState(undefined);resetSelection();
        requestAnimationFrame(()=>opener.current?.focus({preventScroll:true}));
      }}>
      <header>
        {choosing && <button type="button" className="crm-secondary" onClick={()=>{setChoosing(false);setTerm("");input.current?.focus();}}>Voltar</button>}
        <div className="workspace-search-heading"><span className="workspace-search-icon"><Search size={22} aria-hidden="true"/></span>
          <div><h2 id="workspace-command-title">{choosing ? "Escolha o cliente da decisão" : "Busca global"}</h2>
          {!choosing && <p>Encontre registros e retome de onde parou.</p>}</div>
        </div>
        <button type="button" className="crm-secondary workspace-search-close" aria-label="Fechar busca" onClick={()=>dialog.current?.close()}><X size={20} aria-hidden="true"/></button>
      </header>
      <label className="workspace-search-field"><Search size={20} aria-hidden="true"/>
        <input ref={input} type="search" value={term} maxLength={100} onChange={event=>{setTerm(event.target.value);resetSelection();}}
          aria-label={choosing ? "Buscar cliente" : "Buscar no workspace"} placeholder={choosing ? "Nome do cliente" : "Buscar no workspace"}/>
        {!choosing && <kbd>⌘ / Ctrl K</kbd>}
      </label>
      {!choosing && !!search && <div className="workspace-search-filters" role="group" aria-label="Tipo de registro">
        {(["",...globalRecordKinds] as const).map(kind=><button type="button" key={kind} className="space-pill" aria-pressed={type===kind}
          onClick={()=>{setType(kind);resetSelection();}}>{kind ? recordLabels[kind] : "Tudo"}</button>)}
      </div>}
      <div className="workspace-search-body" data-preview={previewOpen && !!selected} data-detail={!!selected && !choosing}>
        <div className="workspace-command-results" ref={list}>
          {needsRequest && !visible && <p role="status">{search ? "Buscando…" : "Carregando atalhos…"}</p>}
          {visible?.error && <p role="alert">{visible.error} {visible.status===401
            ? <a href={"/signin-with-chatgpt?"+new URLSearchParams({return_to:window.location.pathname+window.location.search+window.location.hash})}>Entrar</a>
            : <button type="button" className="crm-secondary" onClick={()=>{setState(undefined);setAttempt(current=>current+1);}}>Tentar novamente</button>}</p>}
          {data?.clients && (data.clients.length ? <ul>{data.clients.map(item=><li key={item.href}><a href={item.href} data-search-item>{item.title}<ArrowRight size={16}/></a></li>)}</ul>
            : <p role="status">Nenhum cliente encontrado. <a href="/carteira?vista=contas">Ver clientes</a></p>)}
          {data?.groups && (data.groups.length ? <><p className="workspace-search-result-count" role="status">Resultados ({records.length}{data.groups.some(result=>result.more) ? "+" : ""})</p>
            {data.groups.map(section=><div key={section.kind}>{group(recordLabels[section.kind],section.items,section.more)}</div>)}</>
            : <p role="status">Nenhum registro encontrado. Tente outro termo ou filtro.</p>)}
          {data?.recovery && <>{group("Favoritos",data.recovery.favorites)}{group("Vistos recentemente",data.recovery.recent)}
            {!data.recovery.favorites.length && !data.recovery.recent.length && <p role="status">Seus favoritos e os registros que você abrir aparecem aqui.</p>}</>}
          {!choosing && search.length===1 && <p role="status">Digite ao menos dois caracteres.</p>}
          {actions.length>0 && <details className="workspace-search-shortcuts" open={!search || undefined}><summary>Ações do HUB</summary>
            <ul>{actions.map(([title,href])=><li key={title}>{href ? <a href={href} data-search-item>{title}<ArrowRight size={16}/></a>
              : <button type="button" data-search-item onClick={()=>{setChoosing(true);setTerm("");resetSelection();input.current?.focus();}}>{title}<ArrowRight size={16}/></button>}</li>)}</ul></details>}
        </div>
        {selected && !choosing && <aside id="workspace-search-preview" className="workspace-search-preview" aria-label="Prévia do resultado">
          <button type="button" className="crm-secondary workspace-preview-back" onClick={closePreview}><ArrowLeft size={16}/> Voltar aos resultados</button>
          <small>{recordLabels[selected.kind]}</small>
          <h3 ref={preview} tabIndex={-1}>{selected.title}</h3>
          {selected.excerpt && <p>{selected.excerpt}</p>}
          <RecordActions key={recordKey(selected)} item={selected} href={selected.href} favorite={selected.favorite}/>
          <a className="crm-primary" href={selected.href}>Abrir registro <ArrowRight size={16} aria-hidden="true"/></a>
        </aside>}
      </div>
      {!choosing && <footer><span>↑ ↓ Navegar · Enter Selecionar · Esc Fechar</span><button type="button" className="crm-secondary" onClick={launchCapture}><Zap size={16} aria-hidden="true"/> Capturar</button></footer>}
    </dialog>
    {capture && <UniversalCapture close={resumeSearch} saved={resumeSearch}/>}
  </>;
}
