/* eslint-disable @next/next/no-location-assign-relative-destination -- Pages requires full document navigation. */
"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, CalendarDays, ChevronDown, FileText, Grid2X2, List, LockKeyhole, Pin, Plus, Search, Star, UsersRound } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AccentSurface } from "../workspace/accent-surface";
import { WorkspaceShell } from "../workspace/shell";
import { useWorkspaceQuery } from "../workspace/use-query";
import { workspaceError,writeWorkspace } from "../workspace/http";
import { notesApi,RequestState,TagChips,timestamp,useSpaceSearch } from "../meu-espaco/client";
import { noteHref,templates,type Note,type NoteCard,type Option } from "../meu-espaco/model";
import { ArchiveAction } from "../lixeira/archive-action";
import { recordFavoriteChanged } from "../workspace/record-actions";
import { templatesApi, type NoteTemplate } from "../meu-espaco/note-templates";
import { PersonalTemplates } from "./template-dialogs";
import { NoteEditor } from "./editor";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "../meu-espaco/space.css";

type Listing = {me:string; canTrash:boolean; items:NoteCard[]; tags:string[]; companies:Option[]; next:boolean};
const errorText="Não foi possível salvar sua preferência.";

export default function NotesPage() {
  const query = new URLSearchParams(useSpaceSearch());
  const [focusedNote,setFocusedNote]=useState("");
  const id=query.get("id")||"";
  const fresh=query.get("nova")||"";
  const personalId=fresh ? query.get("pessoal") || "" : "";
  const [models,setModels]=useState(false);
  const personal=useWorkspaceQuery<{items:NoteTemplate[]}>(personalId?templatesApi:"","Não foi possível carregar o modelo pessoal.");
  const personalTemplate=personal.data?.items.find(item=>item.id===personalId);
  const template=query.get("modelo")||"Em branco";
  const [filters,setFilters]=useState({q:"",tag:"",favoritas:"0",pagina:"1"});
  const [view,setView]=useState<"grid"|"list">("grid");
  const list=useWorkspaceQuery<Listing>(notesApi+"?"+new URLSearchParams(filters),"Não foi possível carregar as anotações.");
  const {refresh:refreshNotes}=list;
  useEffect(()=>{
    window.addEventListener(recordFavoriteChanged,refreshNotes);
    return ()=>window.removeEventListener(recordFavoriteChanged,refreshNotes);
  },[refreshNotes]);
  const note=useWorkspaceQuery<Note>(id?notesApi+"?"+new URLSearchParams({id}):"","Não foi possível abrir esta anotação.");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState("");
  const editor=!!(id||fresh);
  const pinned=list.data?.items.filter(item=>item.pinned) ?? [];
  const recent=list.data?.items.filter(item=>!item.pinned) ?? [];
  function start(model:keyof typeof templates) {
    location.assign("/anotacoes?"+new URLSearchParams({nova:crypto.randomUUID(),modelo:model}));
  }
  function filter(patch:Partial<typeof filters>){setFilters(prev=>({...prev,pagina:"1",...patch}));}
  async function preference(item:NoteCard,change:Partial<Pick<NoteCard,"favorite"|"pinned">>){
    setBusy(item.id);setError("");
    try {await writeWorkspace(notesApi,{action:"preference",id:item.id,...change},errorText);window.dispatchEvent(new Event(recordFavoriteChanged));}
    catch(problem){setError(workspaceError(problem,errorText).message);}
    finally{setBusy("");}
  }
  function cards(items:NoteCard[],fixed=false) {
    return <ul className="space-note-grid" data-view={view} data-fixed={fixed}>
      {items.map(item=><li key={item.id} data-eba-surface="soft-light">
        <div className="space-note-actions">
          {fixed?<Pin size={18} className="space-accent" aria-hidden="true"/>:<FileText size={18} aria-hidden="true"/>}
          <div>
            <button type="button" className="space-icon-action" aria-label={"Fixar "+item.title} aria-pressed={item.pinned} disabled={!!busy}
              onClick={()=>void preference(item,{pinned:!item.pinned})}><Pin size={17} aria-hidden="true"/></button>
            <button type="button" className="space-icon-action" aria-label={"Favoritar "+item.title} aria-pressed={item.favorite} disabled={!!busy}
              onClick={()=>void preference(item,{favorite:!item.favorite})}><Star size={18} aria-hidden="true"/></button>
          </div>
        </div>
        <h3><a href={noteHref(item.id)}>{item.title}</a></h3>
        {!!item.excerpt&&<p className="space-excerpt">{item.excerpt}</p>}
        <TagChips tags={item.tags}/>
        {list.data?.canTrash&&item.canEdit&&<ArchiveAction item={{kind:"note",scope:"",target:item.id}}
          title={item.title} onArchived={()=>list.refresh()}/>}
        <div className="space-meta"><span><CalendarDays size={15} aria-hidden="true"/>{timestamp(item.updated)}</span>
          <span>{item.shared ? <UsersRound size={15} aria-hidden="true"/> : <LockKeyhole size={15} aria-hidden="true"/>}{item.shared?"Compartilhada":"Privada"}</span></div>
      </li>)}</ul>;
  }
  return <WorkspaceShell current="/anotacoes" recordFocus={!!(id||fresh) && focusedNote===(id||fresh)} canTrash={list.data?.canTrash} title={editor?"Editor de anotação":"Anotações"}>
    <div className="space-page">
      {models&&<PersonalTemplates close={()=>setModels(false)} openTemplate={personalId=>location.assign("/anotacoes?"+new URLSearchParams({nova:crypto.randomUUID(),pessoal:personalId}))}/>}
      {editor ? <>
        <a className="space-back" href="/anotacoes"><ArrowLeft size={18} aria-hidden="true"/> Todas as anotações</a>
        <RequestState loading={list.loading&&!list.data || !!id&&note.loading&&!note.data || !!personalId&&personal.loading} error={list.error||note.error||personal.error} retry={()=>{list.refresh();note.refresh();personal.refresh();}}>
          {personalId && personal.data && !personalTemplate && <p role="alert">Modelo indisponível.</p>}
          {list.data && (!personalId || personalTemplate) && (fresh || note.data) && <NoteEditor personalTemplate={personalTemplate} key={id||fresh} id={id||fresh} existing={note.data} focusMode={focusedNote===(id||fresh)} onFocusMode={active=>setFocusedNote(active?(id||fresh):"")} readOnly={query.get("ler")==="1"}
            me={list.data.me} canTrash={list.data.canTrash} companies={list.data.companies} tags={list.data.tags} template={Object.hasOwn(templates,template)?template as keyof typeof templates:"Em branco"}/>}
        </RequestState>
      </> : <>
        <AccentSurface className="space-hero space-notes-hero" variant="wave" aria-labelledby="space-notes-title">
          <span className="space-icon space-hero-icon"><FileText size={28} aria-hidden="true"/></span>
          <div><div className="space-crumb">Meu espaço <span> / </span> Anotações</div>
            <h1 id="space-notes-title">Anotações</h1><p>Organize ideias, decisões e aprendizados.</p></div>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className="space-primary space-new-note">
              <Plus size={20} aria-hidden="true"/> Nova anotação <ChevronDown size={15} aria-hidden="true"/>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="space-menu" align="end" sideOffset={8} collisionPadding={12}>
              {(Object.keys(templates) as (keyof typeof templates)[]).map(model=><DropdownMenuItem key={model}
                className="space-menu-item" onSelect={()=>start(model)}>{model}</DropdownMenuItem>)}
              <DropdownMenuItem className="space-menu-item" onSelect={()=>setModels(true)}>Meus modelos</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </AccentSurface>
        <section className="space-note-filters" aria-label="Filtros de anotações">
          <label className="space-search"><Search size={19} aria-hidden="true"/><span className="sr-only">Buscar nas anotações</span>
            <input type="search" placeholder="Buscar nas anotações…" value={filters.q} maxLength={120} onChange={e=>filter({q:e.target.value})}/></label>
          <div className="space-inline"><div className="space-segments space-grow">
            <button className="space-pill" aria-pressed={!filters.tag && filters.favoritas==="0"} onClick={()=>filter({tag:"",favoritas:"0"})}>Todas</button>
            <button className="space-pill" aria-pressed={filters.favoritas==="1"} onClick={()=>filter({favoritas:filters.favoritas==="1"?"0":"1"})}><Star size={15} aria-hidden="true"/>Favoritas</button>
            {(list.data?.tags ?? []).slice(0,5).map(tag=><button className="space-pill" key={tag} aria-pressed={filters.tag===tag}
              onClick={()=>filter({tag:filters.tag===tag?"":tag})}>{tag}</button>)}
            {(list.data?.tags.length??0)>5 && <label><span className="sr-only">Filtrar por tag</span><select value={filters.tag} onChange={e=>filter({tag:e.target.value})}>
              <option value="">Todas as tags</option>{list.data?.tags.map(tag=><option key={tag}>{tag}</option>)}</select></label>}
          </div>
          <div className="space-segments" role="group" aria-label="Layout das anotações">
            <button className="space-icon-action" aria-label="Exibir em lista" aria-pressed={view==="list"} onClick={()=>setView("list")}><List size={20} aria-hidden="true"/></button>
            <button className="space-icon-action" aria-label="Exibir em grade" aria-pressed={view==="grid"} onClick={()=>setView("grid")}><Grid2X2 size={20} aria-hidden="true"/></button>
          </div></div>
        </section>
        {error && <p role="alert" className="space-error">{error}</p>}
        <RequestState loading={list.loading&&!list.data} error={list.error} retry={list.refresh}>{list.data && <>
          {pinned.length>0&&<section className="space-note-group"><h2><Pin size={21} aria-hidden="true"/> Fixadas</h2>{cards(pinned,true)}</section>}
          {recent.length>0&&<section className="space-note-group"><h2><CalendarDays size={21} aria-hidden="true"/> Recentes</h2>{cards(recent)}</section>}
          {!list.data.items.length&&<section className="space-empty" data-eba-surface="soft-light"><FileText size={40} aria-hidden="true"/>
            <h2>{filters.q||filters.tag||filters.favoritas==="1"?"Nenhuma anotação encontrada":"Sua primeira anotação começa aqui"}</h2>
            {filters.q||filters.tag||filters.favoritas==="1"?<button className="crm-secondary" onClick={()=>filter({q:"",tag:"",favoritas:"0"})}>Limpar filtros</button>
              : <><p>Comece em branco ou escolha um modelo para organizar o pensamento.</p>
                <button className="hub-capture-button" onClick={()=>start("Em branco")}>Criar anotação</button></>}
          </section>}
          <div className="space-pager">{Number(filters.pagina)>1&&<button className="crm-secondary" onClick={()=>filter({pagina:String(Number(filters.pagina)-1)})}>Anterior</button>}
            {list.data.next&&<button className="crm-secondary" onClick={()=>filter({pagina:String(Number(filters.pagina)+1)})}>Próxima</button>}</div>
        </>}</RequestState>
      </>}
    </div>
  </WorkspaceShell>;
}
