"use client";

import { useDeferredValue, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowUpRight, BookOpen, FlaskConical, Link2, type LucideIcon } from "lucide-react";
import { ProjectDialog } from "../projetos/context-panel";
import { AccentSurface } from "../workspace/accent-surface";
import { useWorkspaceQuery } from "../workspace/use-query";
import { workspaceError, writeWorkspace } from "../workspace/http";
import type { RecordGroup } from "../workspace/records";
import { destinations, newExperimentHref, type MaterialOrigin, type Origin, type OriginLink } from "./flow-model";

export function FlowHeading({ icon:Icon, title, subtitle, action }: {
  icon:LucideIcon; title:string; subtitle:string; action?:ReactNode;
}) {
  return <AccentSurface className="p11-hero" variant="wave">
    <span className="p11-heading-icon"><Icon size={29} aria-hidden="true"/></span>
    <div className="p11-hero-text"><h1>{title}</h1><p>{subtitle}</p></div>
    {action && <div className="p11-actions">{action}</div>}
  </AccentSurface>;
}
export function FlowCard({ title, icon:Icon, children }: { title:string; icon:LucideIcon; children:ReactNode; }) {
  return <AccentSurface className="p11-card" tone="quiet">
    <h2><Icon size={21} aria-hidden="true"/>{title}</h2>
    {children}
  </AccentSurface>;
}
export function FlowLinks({ items, label }: { items:OriginLink[]; label?:string }) {
  if (!items.length) return null;
  return <ul className="p11-links" aria-label={label}>
    {items.map(({href,title})=><li key={href}><a href={href}><Link2 size={15} aria-hidden="true"/><span>{title}</span><ArrowUpRight size={15} aria-hidden="true"/></a></li>)}
  </ul>;
}
export function FlowError({ problem,retry }: {problem?:string; retry?:()=>void}) {
  return problem ? <div className="p11-error" role="alert">{problem} {retry && <button type="button" className="crm-secondary" onClick={retry}>Tentar novamente</button>}</div> : null;
}

export function InsightDialog({ initialTitle="", initialBody="", origin, sourceTitle, close, saved }: {
  initialTitle?:string; initialBody?:string; origin?:Origin; sourceTitle?:string; close:()=>void; saved:(href:string)=>void;
}) {
  const id = useRef("");
  const [selected,select] = useState<{origin:Origin;title:string}>();
  const [scope,setScope] = useState<"material"|"decision"|"note">("material");
  const [search,setSearch] = useState("");
  const term = useDeferredValue(search.trim());
  const query = useWorkspaceQuery<{groups:RecordGroup[]}>(!origin && !selected && term.length>=2
    ? "/api/busca?" + new URLSearchParams({modo:"global",tipo:scope,q:term}) : "", "Não foi possível buscar origens.");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);setError("");
    id.current ||= crypto.randomUUID();
    try {
      const receipt = await writeWorkspace<{href:string}>("/api/radar",{
        action:"insight",id:id.current,title:form.get("title"),text:form.get("text"),destination:form.get("destination"),
        origin:origin || selected?.origin,
      },"Não foi possível salvar o insight.");
      saved(receipt.href);
    } catch (problem) { setError(workspaceError(problem,"Não foi possível salvar o insight.").message); }
    finally { setBusy(false); }
  }
  return <ProjectDialog title="Salvar insight" close={close} busy={busy} drawer>
    <form className="p11-form p11-dialog-content" onSubmit={save}>
      <p className="p11-subtle">Vínculos com registros restritos seguem as permissões de acesso da origem.</p>
      {(sourceTitle || selected) && <p className="p11-source-pill"><Link2 size={16} aria-hidden="true"/>{sourceTitle || selected?.title}
        {selected && <button type="button" className="crm-secondary" onClick={()=>select(undefined)}>Trocar</button>}</p>}
      <label>Título<input name="title" defaultValue={initialTitle} required maxLength={240}/></label>
      <label>Insight<textarea name="text" defaultValue={initialBody} required rows={5} maxLength={12000}/></label>
      <label>Onde pode ser usado<select name="destination" defaultValue="Aprendizado">
        {destinations.map(value=><option key={value}>{value}</option>)}
      </select></label>
      {!origin && !selected && <details className="p11-disclosure"><summary>Vincular origem</summary>
        <label>Tipo<select value={scope} onChange={event=>setScope(event.target.value as typeof scope)}><option value="material">Material da Biblioteca</option><option value="decision">Decisão de cliente</option><option value="note">Anotação</option></select></label>
        <label>Buscar origem<input type="search" maxLength={100} value={search} onChange={event=>setSearch(event.target.value)}/></label>
        <FlowError problem={query.error?.message}/>
        <div className="p11-choice-list">{query.data?.groups.flatMap(group=>group.items).map(item=><button type="button" className="crm-secondary" key={item.href}
          onClick={()=>select({title:item.title,origin:{kind:scope,id:item.id,scope:item.scope,version:0}})}>{item.title}</button>)}</div>
      </details>}
      <FlowError problem={error}/>
      <div className="p11-actions"><button type="button" className="crm-secondary" onClick={close} disabled={busy}>Cancelar</button>
        <button className="crm-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar insight"}</button></div>
    </form>
  </ProjectDialog>;
}

export function LibraryRadarContext({ id, version }: {id:string;version:number}) {
  const query = useWorkspaceQuery<MaterialOrigin>("/api/radar?" + new URLSearchParams({material:id}),"Contexto indisponível.");
  const {data} = query;
  if (!data) return null;
  return <FlowCard title="Radar e experimentos" icon={BookOpen}>
    <FlowLinks items={[...(data.origin ? [data.origin] : []),...data.experiments]}/>
    <div className="p11-actions"><a className="crm-secondary" href={newExperimentHref({material:id,versaoMaterial:String(version)})}><FlaskConical size={17} aria-hidden="true"/>Criar experimento</a></div>
  </FlowCard>;
}
