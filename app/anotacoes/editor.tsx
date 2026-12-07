"use client";

import { useEffect,useRef,useState,type FormEvent } from "react";
import { ArrowDown,ArrowUp,Check,FileText,Focus,Layers3,Link2,List,ListOrdered,LockKeyhole,Plus,Quote,Share2,SquareCheck,Trash2,UsersRound } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { FormHeading,FormMessage,useWorkspaceDialog } from "../workspace/form-patterns";
import { workspaceError,writeWorkspace } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import { attachmentHref,captureHref,isExternalLink,newDocument,noteHref,noteTitle,spaceChange,uuid,type Attachment,type Block,type Note,type NoteDocument,type Option,type templates } from "../meu-espaco/model";
import { Attachments,attachmentAccept,notesApi,RequestState,TagChips,TagsInput,upload,useWideSpace } from "../meu-espaco/client";

const fail="Não foi possível salvar a anotação.";
const blockNames = {text:"Texto", heading:"Título", bullets:"Lista", numbered:"Lista numerada", checklist:"Checklist",
  quote:"Citação",link:"Link para anotação",external:"Link externo", image:"Imagem"} as const;
type Draft = {document:NoteDocument; revision:number};
function localDraft(key:string):Draft | undefined {
  try { return JSON.parse(localStorage.getItem(key) || "null") as Draft | undefined; } catch {return undefined;}
}
function saveDraft(key:string,draft:Draft|null) {
  try {if(draft)localStorage.setItem(key,JSON.stringify(draft));else localStorage.removeItem(key); return true;} catch {return false;}
}

export function NoteEditor({id,existing,me,companies,tags,template,readOnly}:{
  id:string; existing?:Note; me:string; companies:Option[]; tags:string[]; template:keyof typeof templates; readOnly?:boolean;
}) {
  const wide = useWideSpace();
  const lock=readOnly||!!existing&&!existing.canEdit;
  const key="hub:nota:"+me+":"+id;
  const [initial]=useState(()=>!lock ? localDraft(key) : undefined);
  const [doc,setDoc]=useState(()=>initial?.document ?? existing?.document ?? newDocument(template));
  const [record,setRecord]=useState(existing);
  const [files,setFiles]=useState<Attachment[]>(existing?.attachments ?? []);
  const [revision,setRevision]=useState(initial?.revision ?? existing?.revision ?? 0);
  const [dirty,setDirty]=useState(!!initial);
  const [saving,setSaving]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [failed,setFailed]=useState("");
  const [conflict,setConflict]=useState(!!initial&&!!existing&&initial.revision!==existing.revision);
  const [recoverable,setRecoverable]=useState(true);
  const [share,setShare]=useState(false);
  const [focusMode,setFocusMode]=useState(false);
  const [add,setAdd]=useState<string|null>(null);
  const [fileBusy,setFileBusy]=useState(false);
  const [fileError,setFileError]=useState("");
  const [online,setOnline]=useState(()=>typeof navigator==="undefined"||navigator.onLine);
  const current=useRef(doc);
  const savedRevision=useRef(revision);
  const panelRef=useRef<HTMLDivElement>(null);

  function update(next:NoteDocument){
    current.current=next;
    setDoc(next);setDirty(true);setFailed("");
    setRecoverable(saveDraft(key,{document:next,revision:savedRevision.current}));
  }
  useEffect(()=>{
    const updateOnline=()=>setOnline(navigator.onLine);
    window.addEventListener("online",updateOnline);window.addEventListener("offline",updateOnline);
    return ()=>{window.removeEventListener("online",updateOnline);window.removeEventListener("offline",updateOnline);};
  },[]);
  useEffect(()=>{
    if(lock||!dirty||conflict||!online||saving||failed||!uuid.safeParse(id).success)return;
    const timer=window.setTimeout(async ()=>{
      const snapshot=current.current;
      setSaving(true);
      try {
        const confirmed=await writeWorkspace<Note>(notesApi,{action:"save",id,revision,document:snapshot},fail);
        setRecord(confirmed);
        setFiles(all=>[...new Map([...all,...confirmed.attachments].map(file=>[file.id,file])).values()]);
        setRevision(confirmed.revision);
        savedRevision.current=confirmed.revision;
        const newer=current.current!==snapshot;
        setDirty(newer);
        if(newer)setRecoverable(saveDraft(key,{document:current.current,revision:confirmed.revision}));
        else saveDraft(key,null);
        if (!revision) history.replaceState(null,"",noteHref(id));
        window.dispatchEvent(new Event(spaceChange));
      } catch(problem) {
        const error=workspaceError(problem,fail);
        if(error.status===409)setConflict(true);
        else setFailed(error.message);
      } finally {setSaving(false);}
    },650);
    return ()=>window.clearTimeout(timer);
  },[attempt,dirty,revision,doc,conflict,failed,id,key,lock,online,saving]);
  useEffect(()=>{
    if (!dirty && !saving) return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty,saving]);
  async function duplicate(){
    if (saving) return;
    setSaving(true);
    try {
      const nextId=crypto.randomUUID();
      await writeWorkspace(notesApi,{action:"save",id:nextId,revision:0,document:current.current},fail);
      saveDraft(key,null);
      location.assign(noteHref(nextId));
    } catch(problem){setSaving(false);setFailed(workspaceError(problem,fail).message);}
  }
  function patchSection(at:number,patch:Partial<NoteDocument["sections"][number]>){
    update({...doc,sections:doc.sections.map((section,index)=>index===at?{...section,...patch}:section)});
  }
  function addBlock(sectionId:string,block:Block){
    update({...doc,sections:doc.sections.map(section=>section.id===sectionId?{...section,blocks:[...section.blocks,block]}:section)});
    setAdd(null);requestAnimationFrame(()=>panelRef.current?.querySelector<HTMLElement>("#block-"+block.id+" :is(textarea,input)")?.focus());
  }
  async function attach(file:File){
    if (doc.attachmentIds.length>=5||fileBusy)return;
    setFileBusy(true);setFileError("");
    try {
      const saved=await upload(crypto.randomUUID(),file);
      setFiles(all=>[...all,saved]);update({...current.current,attachmentIds:[...current.current.attachmentIds,saved.id]});
    } catch(problem){setFileError(workspaceError(problem,"Não foi possível anexar o arquivo.").message);}
    finally {setFileBusy(false);}
  }
  const status=conflict?"Conflito de edição":!online?"Sem conexão":saving?"Salvando…":failed?"Salvamento interrompido":dirty?"Alterações pendentes":record?"Salvo automaticamente":"Rascunho novo";
  const linked=companies.find(c=>c.id===doc.company);
  const attached=files.filter(f=>doc.attachmentIds.includes(f.id));
  return <div className="space-editor-grid" data-focus={focusMode} ref={panelRef}>
    <div className="space-editor-main">
      <AccentSurface tone="quiet" className="space-editor-header">
        <div className="space-editor-meta"><span className="space-pill"><FileText size={17} aria-hidden="true"/> Nota</span>
          {!lock&&<span role="status" className="space-save">{!dirty&&record&&<Check size={17} aria-hidden="true"/>}{status}</span>}
          <button type="button" className="space-pill" aria-pressed={focusMode} onClick={()=>setFocusMode(on=>!on)}>
            <Focus size={16} aria-hidden="true"/> Modo foco
          </button>
          <span className="space-pill">{record?.shared ? <UsersRound size={16} aria-hidden="true"/> : <LockKeyhole size={16} aria-hidden="true"/>}{record?.shared?"Compartilhada":"Privada"}</span>
        </div>
        {lock ? <><h1>{noteTitle(doc.title)}</h1><p className="space-body-text">{doc.summary}</p></> :
          <><label className="sr-only" htmlFor="space-note-title">Título da anotação</label>
            <input id="space-note-title" className="space-note-title" placeholder="Título da anotação" value={doc.title} maxLength={240}
              onChange={e=>update({...doc,title:e.target.value})}/>
            <label className="sr-only" htmlFor="space-note-summary">Resumo da anotação</label>
            <textarea id="space-note-summary" rows={2} placeholder="Resumo, se quiser" value={doc.summary} maxLength={1200}
              onChange={e=>update({...doc,summary:e.target.value})}/></>}
      </AccentSurface>
      {!recoverable&&<FormMessage>Rascunho local indisponível. Mantenha esta página aberta até salvar.</FormMessage>}
      {failed&&<div className="space-notice" role="alert">{failed}<button className="crm-secondary" onClick={()=>{setFailed("");setAttempt(x=>x+1);}}>Tentar novamente</button></div>}
      {conflict&&<div className="space-notice" role="alert">Outra sessão salvou uma versão mais recente. Seu texto está neste navegador.
        <a className="crm-secondary" href={noteHref(id)+"&ler=1"} target="_blank" rel="noreferrer">Ver versão atual</a>
        <button className="crm-secondary" disabled={saving} onClick={()=>void duplicate()}>Salvar minha versão como nova nota privada</button>
      </div>}
      {doc.sections.map((section,index)=>{
        const type = section.blocks[0]?.type;
        const SectionIcon = type==="checklist" ? SquareCheck : type==="bullets" ? List :
          type==="numbered" ? ListOrdered : type==="quote" ? Quote : Layers3;
        return <section key={section.id} data-eba-surface="standard" className="space-note-section" data-first={index===0}>
        <div className="space-section-head"><span className="space-icon"><SectionIcon size={20} aria-hidden="true"/></span>
          {lock?<h2>{section.title||"Anotação"}</h2>:<input aria-label={"Título da seção "+(index+1)} value={section.title} maxLength={144}
            placeholder={index===0?"Conteúdo":"Nome da seção"} onChange={e=>patchSection(index,{title:e.target.value})}/>}
        </div>
        {section.blocks.map((block,i)=><div id={"block-"+block.id} className="space-block" key={block.id}>
          <BlockView block={block} lock={!!lock} links={record?.links ?? {}}
            change={next=>patchSection(index,{blocks:section.blocks.map((b,k)=>k===i?next:b)})}/>
          {!lock&&<div className="space-block-actions">
            {[[-1,ArrowUp,"Subir"],[1,ArrowDown,"Descer"]].map(([delta,Icon,label])=>{
              const Move=Icon as typeof ArrowUp;const to=i+Number(delta);
              return <button type="button" key={String(label)} className="space-icon-action" aria-label={label+" bloco "+(i+1)}
                disabled={to<0||to>=section.blocks.length} onClick={()=>{const blocks=[...section.blocks];[blocks[i],blocks[to]]=[blocks[to],blocks[i]];patchSection(index,{blocks});}}>
                <Move size={16} aria-hidden="true"/></button>;
            })}
            <button type="button" className="space-icon-action" aria-label={"Remover bloco "+(i+1)}
              onClick={()=>patchSection(index,{blocks:section.blocks.filter(b=>b.id!==block.id)})}><Trash2 size={16} aria-hidden="true"/></button>
          </div>}
        </div>)}
        {!lock&&<button type="button" className="space-add-block" onClick={()=>setAdd(section.id)} disabled={section.blocks.length>=30}><Plus size={18} aria-hidden="true"/>Adicionar bloco</button>}
      </section>;})}
      {!lock&&<button className="crm-secondary" disabled={doc.sections.length>=16} onClick={()=>update({...doc,sections:[...doc.sections,{id:crypto.randomUUID(),title:"",blocks:[]}]})}><Plus size={18} aria-hidden="true"/>Adicionar seção</button>}
    </div>
    <details key={String(wide)} open={wide || undefined} hidden={focusMode} className="space-context" data-eba-surface="standard"><summary>Contexto</summary>
      {linked&&lock&&<p>Cliente · {linked.name}</p>}
      {!lock&&companies.length>0&&<label>Cliente vinculado<select value={doc.company??""} onChange={e=>update({...doc,company:e.target.value||null})}>
        <option value="">Sem cliente</option>{companies.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>}
      {record?.capture&&<a className="space-link" href={captureHref(record.capture)}><Link2 size={17} aria-hidden="true"/>Abrir captura original</a>}
      <Attachments files={attached}/>
      {!lock&&<><TagsInput tags={doc.tags} suggestions={tags.slice(0,5)} change={tags=>update({...doc,tags})}/>
        <label>Anexar arquivo<input type="file" accept={attachmentAccept} disabled={fileBusy||doc.attachmentIds.length>=5}
          onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void attach(file);}}/></label>
        {fileBusy&&<p role="status">Enviando arquivo…</p>}{fileError&&<FormMessage>{fileError}</FormMessage>}
        {attached.map(file=><button className="crm-secondary" key={file.id} onClick={()=>update({...doc,attachmentIds:doc.attachmentIds.filter(a=>a!==file.id)})}>Remover {file.name}</button>)}
        {record&&<button className="crm-secondary" onClick={()=>setShare(true)}><Share2 size={17} aria-hidden="true"/>Compartilhar</button>}
      </>}
      {lock&&<TagChips tags={doc.tags}/>}
    </details>
    {add&&<BlockPicker close={()=>setAdd(null)} saved={block=>addBlock(add,block)}/>}
    {share&&record&&<Share note={record} close={()=>setShare(false)} saved={value=>{setRecord(value);setShare(false);}}/>}
  </div>;
}

function BlockView({block,lock,links,change}:{block:Block;lock:boolean;links:Record<string,string>;change:(next:Block)=>void}){
  if ("text" in block) {
    if (lock) return block.type==="heading" ? <h3>{block.text}</h3> : block.type==="quote" ?
      <blockquote className="space-body-text">{block.text}</blockquote> : <p className="space-body-text">{block.text}</p>;
    return <textarea className="space-editor-text" data-kind={block.type} rows={block.type==="heading"?1:3} maxLength={12000} value={block.text} placeholder={blockNames[block.type]}
      aria-label={blockNames[block.type]} onChange={e=>change({...block,text:e.target.value})}/>;
  }
  if ("items" in block){
    const ItemList=block.type==="numbered"?"ol":"ul";
    const completed=block.type==="checklist" ? block.items.filter(item=>item.checked).length : null;
    return <div className="space-block-list" data-kind={block.type}>
      {completed!==null&&<div className="space-check-progress">
        <span>{completed} de {block.items.length} concluídos</span>
        <progress aria-label="Itens concluídos" value={completed} max={Math.max(1,block.items.length)}/>
      </div>}
      <ItemList>{block.items.map((item,i)=><li key={item.id}>
        {block.type==="checklist"&&"checked" in item&&<input type="checkbox" disabled={lock} checked={item.checked}
          aria-label={(item.checked?"Reabrir ":"Concluir ")+(item.text||"item "+(i+1))}
          onChange={e=>change({...block,items:block.items.map(old=>old.id===item.id?{...old,checked:e.target.checked}:old)})}/>}
        {lock?<span data-done={"checked" in item&&item.checked}>{item.text}</span>:
          <input data-done={"checked" in item&&item.checked} value={item.text} maxLength={1500} aria-label={"Item "+(i+1)} placeholder="Escreva um item" onChange={e=>{
            const edit={...item,text:e.target.value};change(block.type==="checklist"
              ? {...block,items:block.items.map(old=>old.id===item.id?{...old,text:edit.text}:old)}
              : {...block,items:block.items.map(old=>old.id===item.id?{...old,text:edit.text}:old)});
          }}/>}
        {!lock&&<button type="button" className="space-icon-action" aria-label={"Remover item "+(i+1)} onClick={()=>change(block.type==="checklist"
          ? {...block,items:block.items.filter(old=>old.id!==item.id)}:{...block,items:block.items.filter(old=>old.id!==item.id)})}><Trash2 size={15} aria-hidden="true"/></button>}
      </li>)}</ItemList>
      {!lock&&<button className="crm-secondary" type="button" disabled={block.items.length>=40}
        onClick={()=>{const item={id:crypto.randomUUID(),text:""};change(block.type==="checklist"
          ? {...block,items:[...block.items,{...item,checked:false}]}:{...block,items:[...block.items,item]});}}>Adicionar item</button>}
    </div>;
  }
  if(block.type==="image")return <figure className="space-note-image">
    {/* Private images are served by the authenticated Worker. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={attachmentHref(block.attachment)} alt={block.alt}/>
    {!lock&&<label>Texto alternativo<input value={block.alt} maxLength={240} onChange={e=>change({...block,alt:e.target.value})}/></label>}
  </figure>;
  if(block.type==="external")return <a className="space-link" href={block.url} rel="noreferrer" target="_blank"><Link2 size={17}/>{block.label||block.url}</a>;
  return links[block.target] ? <a className="space-link" href={noteHref(block.target)}><Link2 size={17}/>{links[block.target]}</a>
    : <span className="space-caption">Anotação vinculada{lock?" indisponível":""}</span>;
}

function BlockPicker({close,saved}:{close:()=>void;saved:(value:Block)=>void}){
  const modal=useWorkspaceDialog("#space-block-title");
  const [type,setType]=useState<keyof typeof blockNames>("text");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [term,setTerm]=useState("");
  const notes=useWorkspaceQuery<{items:Note[]}>(type==="link"?notesApi+"?"+new URLSearchParams({q:term}):"","Não foi possível buscar anotações.");
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;
    const f=new FormData(event.currentTarget);
    const id=crypto.randomUUID();
    if(type==="checklist")saved({id,type,items:[{id:crypto.randomUUID(),text:"",checked:false}]});
    else if(type==="bullets"||type==="numbered")saved({id,type,items:[{id:crypto.randomUUID(),text:""}]});
    else if(type==="link")saved({id,type,label:"",target:String(f.get("target"))});
    else if(type==="external"){
      const url=String(f.get("url")).trim();if(!isExternalLink(url)){setError("Use um endereço HTTP ou HTTPS válido.");return;}
      saved({id,type,label:String(f.get("label")),url});
    } else if(type==="image"){
      const file=f.get("image");
      const alt=String(f.get("alt")).trim();
      if(!(file instanceof File)||!file.size||!alt){setError("Escolha a imagem e descreva seu conteúdo.");return;}
      setBusy(true);
      try {const image=await upload(id,file);
        if(!image.mime.startsWith("image/")){setError("Selecione JPG, PNG ou WebP.");return;}
        saved({id,type,attachment:image.id,alt});
      } catch(problem){setError(workspaceError(problem,"Não foi possível enviar a imagem.").message);}
      finally{setBusy(false);}
    } else saved({id,type,text:""});
  }
  return <dialog ref={modal} className="hub-dialog space-convert" aria-labelledby="space-block-title" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <FormHeading id="space-block-title" icon={Plus} title="Adicionar bloco" close={close} busy={busy}/>
    <form className="space-capture-body" onSubmit={submit}>
      <label>Tipo de bloco<select value={type} disabled={busy} onChange={e=>{setType(e.target.value as keyof typeof blockNames);setError("");}}>
        {Object.entries(blockNames).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
      {type==="link"&&<><label>Buscar anotação<input value={term} maxLength={120} onChange={e=>setTerm(e.target.value)} /></label>
        <label>Anotação<select required name="target"><option value="">Selecione</option>{notes.data?.items.map(note=><option key={note.id} value={note.id}>{note.title}</option>)}</select></label>
        {notes.error&&<FormMessage>{notes.error.message}</FormMessage>}</>}
      {type==="external"&&<><label>Endereço<input required name="url" type="url" maxLength={2048}/></label><label>Rótulo<input name="label" maxLength={240}/></label></>}
      {type==="image"&&<><label>Imagem<input required type="file" name="image" accept=".jpg,.jpeg,.png,.webp"/></label><label>Texto alternativo<input required name="alt" maxLength={240}/></label></>}
      {!!error&&<FormMessage>{error}</FormMessage>}
      <button className="hub-capture-button" disabled={busy}>{busy?"Enviando…":"Adicionar bloco"}</button>
    </form>
  </dialog>;
}

function Share({note,close,saved}:{note:Note;close:()=>void;saved:(value:Note)=>void}){
  const panel=useWorkspaceDialog("#space-share-title");
  const people=useWorkspaceQuery<{members:Option[]}>(notesApi+"?"+new URLSearchParams({membros:note.id}),"Não foi possível listar os membros.");
  const [checked,setChecked]=useState(note.readers);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;setBusy(true);setError("");
    try{saved(await writeWorkspace(notesApi,{action:"share",id:note.id,readers:checked},"Não foi possível salvar o compartilhamento."));}
    catch(problem){setError(workspaceError(problem,fail).message);setBusy(false);}
  }
  return <dialog ref={panel} className="hub-dialog space-convert" aria-labelledby="space-share-title" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <FormHeading id="space-share-title" icon={Share2} title="Compartilhar anotação" description="Escolha quem pode ler esta anotação." close={close} busy={busy}/>
    <form className="space-capture-body" onSubmit={submit}>
      <RequestState loading={people.loading} error={people.error} retry={people.refresh}>
        {people.data?.members.length ? people.data.members.map(member=><label key={member.id} className="space-check">
          <input type="checkbox" disabled={busy} checked={checked.includes(member.id)}
            onChange={e=>setChecked(e.target.checked?[...checked,member.id]:checked.filter(id=>id!==member.id))}/>{member.name}</label>)
          : <p>Nenhum outro membro disponível.</p>}
      </RequestState>
      {error&&<FormMessage>{error}</FormMessage>}
      <button className="hub-capture-button" disabled={!people.data||busy}>{busy?"Salvando…":"Salvar acesso"}</button>
    </form>
  </dialog>;
}
