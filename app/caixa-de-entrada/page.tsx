/* eslint-disable @next/next/no-location-assign-relative-destination -- Pages uses full document navigation. */
"use client";

import { ContextPanel } from "../projetos/context-panel";

import { useRecordOpened } from "../workspace/record-actions";
import { ArchiveAction } from "../lixeira/archive-action";

import { useEffect, useState, type FormEvent } from "react";
import { Archive, ArrowLeft, ArrowRight, CalendarDays, Check, FileText, Filter, Inbox, Layers3, Link2, Search, Zap } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { CaptureButton } from "../workspace/capture";
import { WorkspaceShell } from "../workspace/shell";
import { useWorkspaceQuery } from "../workspace/use-query";
import { FormHeading,FormMessage,useWorkspaceDialog } from "../workspace/form-patterns";
import { workspaceError,writeWorkspace } from "../workspace/http";
import { channels,formats } from "../conteudo/model";
import { today } from "../crm/model";
import { taskKinds } from "../execucao/model";
import { Attachments,CaptureIcon,inboxApi,optionsApi,RequestState,TagChips,timestamp,useSpaceSearch,useWideSpace } from "../meu-espaco/client";
import { captureHref,captureKinds,isExternalLink,spaceChange,type Capture,type Destination,type DestinationKind,type SpaceOptions } from "../meu-espaco/model";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "../meu-espaco/space.css";

type Entry = Capture & {pendingKind?:DestinationKind;pendingScope?:string};
type Listing={items:Entry[];total:number;pending:number;next:boolean};
const labels={nota:"Transformar em nota",tarefa:"Criar tarefa",estudo:"Criar estudo",pauta:"Virar pauta"} as const;
const actions={nota:"convert",tarefa:"task",estudo:"study",pauta:"editorial"} as const;
const errorText="Não foi possível organizar a captura.";

function InboxArt() {return <div className="space-inbox-art" aria-hidden="true"><span/><span/><span><Inbox size={51}/></span></div>;}

export default function InboxPage() {
  const [filters,setFilters]=useState({q:"",tipo:"",data:"todas",vista:"pendentes",ordem:"recentes",pagina:"1"});
  const id = new URLSearchParams(useSpaceSearch()).get("id") || "";
  const wide = useWideSpace();
  const list=useWorkspaceQuery<Listing>(id?"":inboxApi+"?"+new URLSearchParams(filters),"Não foi possível abrir a caixa de entrada.");
  const item=useWorkspaceQuery<Entry>(id?inboxApi+"?"+new URLSearchParams({id}):"","Não foi possível abrir a captura.");
  useRecordOpened(item.data && !item.data.archivedAt ? {kind:"capture",id:item.data.id,scope:""} : undefined);
  const options=useWorkspaceQuery<SpaceOptions>(optionsApi,"Não foi possível obter os destinos.");
  const [convert,setConvert]=useState<{item:Entry;kind:DestinationKind} | null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState("");
  const [lastArchived,setLastArchived]=useState("");
  const {refresh:refreshList}=list;
  const {refresh:refreshItem}=item;
  const {refresh:refreshOptions}=options;
  useEffect(()=>{
    const refresh=()=>{refreshList();refreshItem();refreshOptions();};
    window.addEventListener(spaceChange,refresh);
    return ()=>window.removeEventListener(spaceChange,refresh);
  },[refreshList,refreshItem,refreshOptions]);
  function filter(patch:Partial<typeof filters>) {setFilters(old=>({...old,pagina:"1",...patch}));}
  async function archive(id:string, archived:boolean) {
    setError("");setBusy(id);
    try {await writeWorkspace(inboxApi,{action:"archive",id,archived},errorText);
      setNotice(archived?"Captura arquivada.":"Captura restaurada.");setLastArchived(archived?id:"");
      list.refresh();item.refresh();options.refresh();
    } catch(problem){setError(workspaceError(problem,errorText).message);}
    finally {setBusy("");}
  }
  const excerpt = (entry:Entry) => {
    const [first, ...rest] = entry.body.split("\n");
    return first === entry.title && rest.length ? rest.join("\n").trim() : entry.body;
  };
  const actionsFor=(entry:Entry)=>entry.destinationUnavailable
    ? <p className="space-caption">O destino desta captura está indisponível.</p>
    : entry.destination
    ? <a className="crm-secondary" href={entry.destination.href}>Abrir {entry.destination.kind}<ArrowRight size={16}/></a>
    : entry.archivedAt
      ? <button className="crm-secondary" disabled={!!busy} onClick={()=>void archive(entry.id,false)}>Restaurar</button>
      : <div className="space-inline">
          <details className="space-organize"><summary>Organizar <ArrowRight size={16} aria-hidden="true"/></summary>
            <div>{(entry.pendingKind ? [entry.pendingKind] : Object.keys(labels) as DestinationKind[]).map(kind=>
              <button key={kind} className="crm-secondary" disabled={!options.data} onClick={event=>{
                const disclosure=event.currentTarget.closest("details");disclosure?.querySelector("summary")?.focus();if(disclosure)disclosure.open=false;
                setConvert({item:entry,kind});
              }}>{entry.pendingKind ? "Retomar · " : ""}{labels[kind]}</button>)}
              {options.error&&<p role="alert">{options.error.message}</p>}
            </div>
          </details>
          <button className="crm-secondary" disabled={!!busy} onClick={()=>void archive(entry.id,true)}><Archive size={16} aria-hidden="true"/>Arquivar</button>
        </div>;
  const renderActions=(entry:Entry)=><div className="space-inline">
    {actionsFor(entry)}
    {options.data?.canTrash&&<ArchiveAction item={{kind:"capture",scope:"",target:entry.id}} title={entry.title} onArchived={()=>{
      if(id)location.assign("/caixa-de-entrada");
      else {list.refresh();options.refresh();setNotice("Captura movida para a Lixeira.");}
    }}/>}
  </div>;
  return <WorkspaceShell current="/caixa-de-entrada" canTrash={options.data?.canTrash} title="Caixa de entrada">
    <div className="space-page">
      {id && <a href="/caixa-de-entrada" className="space-back"><ArrowLeft size={17} aria-hidden="true"/> Caixa de entrada</a>}
      <AccentSurface className="space-hero" tone={id?"quiet":undefined} variant={id ? undefined : "wave"}>
        <div><div className="space-crumb">Meu espaço <span> / </span> Caixa de entrada</div>
          <h1>{id ? item.data?.title || "Captura" : "Caixa de entrada"}</h1>
          {!id && <p>Organize o que você guardou e transforme capturas em próximos passos.</p>}</div>
        {!id && <InboxArt/>}
      </AccentSurface>
      {!!error && <FormMessage>{error}</FormMessage>}
      {notice && <div className="space-notice" role="status">{notice}{lastArchived && <button className="crm-secondary" disabled={!!busy}
        onClick={()=>void archive(lastArchived,false)}>Desfazer</button>}</div>}

      {id ? <RequestState loading={item.loading&&!item.data} error={item.error} retry={item.refresh}>{item.data &&
        <section className="space-record" data-eba-surface="standard">
          <div className="space-meta"><CaptureIcon kind={item.data.kind}/>{item.data.kind || "Sem tipo"}<CalendarDays size={16} aria-hidden="true"/>
            <time dateTime={item.data.created}>{timestamp(item.data.created)}</time></div>
          {item.data.body&&<p className="space-body-text">{item.data.body}</p>}
          {item.data.url&&isExternalLink(item.data.url)&&<a href={item.data.url} target="_blank" rel="noreferrer" className="space-link"><Link2 size={17} aria-hidden="true"/>{item.data.url}</a>}
          <TagChips tags={item.data.tags}/><Attachments files={item.data.attachments} context={item.data.archivedAt ? undefined : "capture:"+item.data.id}/>{renderActions(item.data)}
          {!item.data.archivedAt && <ContextPanel record={{kind:"capture",id:item.data.id,scope:""}} editable={!item.data.destination && !item.data.destinationUnavailable}/>}
        </section>}</RequestState> : <>
        <section className="space-toolbar" data-eba-surface="standard" aria-label="Filtros da caixa de entrada">
          <label className="space-search"><Search size={19} aria-hidden="true"/><span className="sr-only">Buscar na caixa de entrada</span>
            <input type="search" placeholder="Buscar na caixa de entrada…" maxLength={120} value={filters.q} onChange={e=>filter({q:e.target.value})}/></label>
          <label className="space-filter"><Filter size={17} aria-hidden="true"/><span className="sr-only">Tipo</span><select value={filters.tipo} onChange={e=>filter({tipo:e.target.value})}>
            <option value="">Todos os tipos</option><option value="sem-tipo">Sem tipo</option>
            {captureKinds.map(kind=><option key={kind}>{kind}</option>)}</select></label>
          <label className="space-filter"><CalendarDays size={17} aria-hidden="true"/><span className="sr-only">Data</span>
            <select value={filters.data} onChange={e=>filter({data:e.target.value})}><option value="todas">Todas as datas</option>
              <option value="hoje">Hoje</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option></select>
          </label>
          <CaptureButton label="Capturar algo"/>
        </section>
        <div className="space-columns">
          <section aria-label="Capturas">
            <div className="space-list-head"><div role="group" aria-label="Visualização da caixa" className="space-segments">
              {[["pendentes","Pendentes"],["organizadas","Organizadas"],["arquivadas","Arquivadas"]].map(([value,label])=>
                <button className="space-pill" key={value} aria-pressed={filters.vista===value} onClick={()=>filter({vista:value})}>{label}</button>)}
            </div><label className="space-sort"><span className="sr-only">Ordem</span><select value={filters.ordem} onChange={e=>filter({ordem:e.target.value})}>
              <option value="recentes">Mais recentes</option><option value="antigas">Mais antigas</option></select></label></div>
            <RequestState loading={list.loading&&!list.data} error={list.error} retry={list.refresh}>{list.data && <>
              <p role="status" className="space-count">{list.data.total} {filters.vista==="pendentes" ? "para organizar" : list.data.total===1 ? "captura" : "capturas"}</p>
              {list.data.items.length ? <ul className="space-inbox-list">{list.data.items.map(entry=><li key={entry.id} data-eba-surface="soft-light">
                <span className="space-icon"><CaptureIcon kind={entry.kind}/></span>
                <div className="space-item"><h2><a href={captureHref(entry.id)}>{entry.title}</a></h2>
                  {!!entry.body && entry.body!==entry.title && <p className="space-excerpt">{excerpt(entry)}</p>}
                  <div className="space-meta"><span>{entry.kind || "Sem tipo"}</span>
                    <span><CalendarDays size={14} aria-hidden="true"/><time dateTime={entry.created}>{timestamp(entry.created)}</time></span>
                    {entry.attachments.length>0 && <span>{entry.attachments.length} {entry.attachments.length===1?"anexo":"anexos"}</span>}
                  </div><TagChips tags={entry.tags}/>{renderActions(entry)}</div>
              </li>)}</ul> : <section className="space-empty" data-eba-surface="soft-light"><InboxArt/>
                <h2>{filters.q || filters.tipo || filters.data!=="todas" ? "Nenhuma captura encontrada" : filters.vista==="pendentes" ? "Tudo em dia na caixa de entrada" : "Nenhuma captura nesta seção"}</h2>
                {filters.q || filters.tipo || filters.data!=="todas" ?
                  <button className="crm-secondary" onClick={()=>filter({q:"",tipo:"",data:"todas"})}>Limpar filtros</button>
                  : filters.vista==="pendentes" ? <><p>As próximas ideias, links e referências que você guardar aparecem aqui.</p><CaptureButton label="Fazer uma captura"/></> :
                    <button className="crm-secondary" onClick={()=>filter({vista:"pendentes"})}>Ver pendentes</button>}
              </section>}
              <div className="space-pager">{Number(filters.pagina)>1&&<button className="crm-secondary" onClick={()=>filter({pagina:String(Number(filters.pagina)-1)})}>Anterior</button>}
                {list.data.next&&<button className="crm-secondary" onClick={()=>filter({pagina:String(Number(filters.pagina)+1)})}>Próxima</button>}</div>
            </>}</RequestState>
          </section>
          <details key={String(wide)} open={wide || undefined} className="space-help" data-eba-surface="standard"><summary>Como usar</summary><ol>
            <li><Zap size={20} aria-hidden="true"/><div><b>Capturar</b><p>Guarde o que importa enquanto está fresco.</p></div></li>
            <li><Layers3 size={20} aria-hidden="true"/><div><b>Organizar</b><p>Escolha o que deve virar nota, trabalho ou estudo.</p></div></li>
            <li><Link2 size={20} aria-hidden="true"/><div><b>Retomar</b><p>Abra o destino pela captura original.</p></div></li>
          </ol></details>
        </div>
      </>}
    </div>
    {convert&&options.data&&<Conversion entry={convert.item} kind={convert.kind} options={options.data}
      close={()=>setConvert(null)} saved={result=>{setConvert(null);setNotice("Captura organizada.");list.refresh();item.refresh();
        if(result.kind==="nota" || result.kind==="pauta")location.assign(result.href + (result.kind==="pauta" ? "&retomar=1" : ""));}}/>}
  </WorkspaceShell>;
}

function Conversion({entry,kind,options,close,saved}:{entry:Entry;kind:DestinationKind;options:SpaceOptions;close:()=>void;saved:(result:Destination)=>void}) {
  const panel=useWorkspaceDialog("#space-convert-title");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const task=kind==="tarefa";
  const editorial=kind==="pauta";
  const destinations=task?options.companies:options.brands;
  const selected=entry.pendingScope || (task?entry.company:"") || (destinations.length===1?destinations[0].id:"");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return;
    const values=new FormData(event.currentTarget);
    const scope=String(values.get("scope")||"");
    const base={id:entry.id,action:actions[kind],title:values.get("title")};
    const payload=kind==="nota"?{action:"convert",id:entry.id,kind}
      :task?{...base,company:scope,kind:values.get("kind"),due:values.get("due"),estimate:values.get("estimate")?Number(values.get("estimate")):null}
      :{...base,brand:scope,body:values.get("body"),...(editorial?{channel:values.get("channel"),format:values.get("format"),due:values.get("due")}:{})};
    setBusy(true);setError("");
    try {saved(await writeWorkspace<Destination>(inboxApi,payload,errorText));}
    catch(problem){setError(workspaceError(problem,errorText).message);setBusy(false);}
  }
  return <dialog className="hub-dialog space-convert" ref={panel} aria-labelledby="space-convert-title" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <FormHeading id="space-convert-title" icon={FileText} title={labels[kind]} close={close} busy={busy}/>
    <form className="space-capture-body" onSubmit={submit}>
      <p>Origem · <b>{entry.title}</b></p>
      {kind!=="nota"&&<fieldset disabled={busy}>
        <label>Título<input name="title" defaultValue={entry.title} required maxLength={240}/></label>
        <label>{task?"Cliente":"Marca"}<select name="scope" defaultValue={selected} required>
          <option value="">Selecione</option>{destinations.filter(item=>!entry.pendingScope||entry.pendingScope===item.id).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        {!destinations.length&&<p role="status">Nenhum destino disponível para a sua conta. Sua captura permanece na caixa.</p>}
        {!task&&<label>{editorial?"Briefing":"Texto do estudo"}<textarea name="body" rows={5}
          defaultValue={[entry.body,entry.url].filter(Boolean).join("\n\n")} required={editorial} maxLength={editorial?6000:12000}/></label>}
        {task&&<><label>Tipo da tarefa<select name="kind">{taskKinds.map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Estimativa em minutos<input name="estimate" type="number" min={0} max={100000}/></label></>}
        {(task||editorial)&&<label>Prazo<input type="date" name="due" defaultValue={today()} required/></label>}
        {editorial&&<div className="space-inline">
          <label>Canal<select name="channel">{channels.map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Formato<select name="format">{formats.map(value=><option key={value}>{value}</option>)}</select></label></div>}
        <p className="space-caption">Os dados deste formulário ficam visíveis no destino. A captura original conserva seu conteúdo e anexos.</p>
      </fieldset>}
      {kind==="nota"&&<p>O conteúdo, as tags e os anexos serão levados para uma anotação privada.</p>}
      {error&&<FormMessage>{error}</FormMessage>}
      <div className="space-inline"><button className="crm-secondary" type="button" disabled={busy} onClick={close}>Cancelar</button>
        <button className="hub-capture-button" disabled={busy||kind!=="nota"&&!destinations.length}><Check size={18} aria-hidden="true"/>{busy?"Organizando…":"Confirmar"}</button></div>
    </form>
  </dialog>;
}
