"use client";

import { useDeferredValue, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, ChartNoAxesCombined, ClipboardList, FileText,
  FlaskConical, Globe, Lightbulb, Link2, Plus, Radar, Search, SlidersHorizontal, Target, Zap } from "lucide-react";
import { ProjectDialog } from "../projetos/context-panel";
import { useWorkspaceQuery } from "../workspace/use-query";
import { WorkspaceShell } from "../workspace/shell";
import { AccentSurface } from "../workspace/accent-surface";
import { writeWorkspace, workspaceError } from "../workspace/http";
import { captureHref } from "../meu-espaco/model";
import { dateLabel, normalize } from "../crm/model";
import { externalHref, insightHref, newExperimentHref, signalHref, type Origin, type OriginLink, type RadarDetail,
  type RadarFeed, type RadarInsight, type RadarSignal } from "./flow-model";
import { FlowCard, FlowError, FlowHeading, FlowLinks, InsightDialog } from "./ui";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "../execucao/workspace.css";
import "./workspace.css";

const radarApi = (params:Record<string,string>) => "/api/radar?" + new URLSearchParams(params);
const compareHref = (items:string[]) => "/radar?" + new URLSearchParams({vista:"comparativo",a:items[0] || "",b:items[1] || ""});
const scoreLabel = (item:RadarSignal) => item.score === 2 ? "Relevância alta" : item.score === 1 ? "Acompanhar" : item.score === 0 ? "Leitura complementar" : "";

function Feed() {
  const [filters,setFilters] = useState({q:"",fonte:"",categoria:"",desde:"",relevancia:""});
  const [page,setPage] = useState(1);
  const [selected,setSelected] = useState<string[]>([]);
  const deferred = useDeferredValue(filters);
  const read = useWorkspaceQuery<RadarFeed>(radarApi({...deferred,pagina:String(page)}),"Não foi possível carregar as novidades.");
  const options = read.data || read.previous;
  function filter(key:keyof typeof filters,value:string) {
    setFilters(previous=>({...previous,[key]:value}));setPage(1);
  }
  return <>
    <FlowHeading icon={Radar} title="Radar de novidades" subtitle="Encontre mudanças que merecem atenção e transforme sinais em próximos passos."
      action={<a className="crm-secondary" href="/radar/fontes"><Globe size={17} aria-hidden="true"/>Fontes e coletas</a>}/>
    <div className="p11-filter-bar">
      <label className="p11-search"><span className="sr-only">Buscar novidade</span><Search size={18} aria-hidden="true"/>
        <input type="search" placeholder="Buscar novidade…" maxLength={120} value={filters.q} onChange={e=>filter("q",e.target.value)}/></label>
      <label>Categoria<select value={filters.categoria} onChange={e=>filter("categoria",e.target.value)}><option value="">Todas</option>
        {options?.themes.map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Fonte<select value={filters.fonte} onChange={e=>filter("fonte",e.target.value)}><option value="">Todas</option>
        {options?.sources.map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Publicada a partir de<input type="date" value={filters.desde} onChange={e=>filter("desde",e.target.value)}/></label>
      <label>Relevância<select value={filters.relevancia} onChange={e=>filter("relevancia",e.target.value)}><option value="">Todas</option><option value="alta">Alta</option></select></label>
    </div>
    <div className="p11-bar"><h2>Novidades</h2><div className="p11-actions">
      <a className="p11-inline" href="/radar#radar">Análises registradas</a>
      <a className="crm-secondary" href={compareHref(selected)}><ChartNoAxesCombined size={17} aria-hidden="true"/>Comparar{selected.length ? " ("+selected.length+"/2)" : ""}</a>
    </div></div>
    <FlowError problem={read.error?.message} retry={read.refresh}/>
    {read.loading && <p role="status">Carregando novidades…</p>}
    {read.data && !read.data.items.length && <p className="p11-empty">Nenhuma novidade neste recorte. Ajuste os filtros ou consulte as fontes.</p>}
    <div className="p11-feed">
      {read.data?.items.map(item=>{
        const checked=selected.includes(item.id);
        return <AccentSurface key={item.id} className="p11-news" tone="quiet">
          <div className="p11-meta"><span className="p11-chip">{item.theme}</span>{item.example && <span className="p11-chip p11-example">Exemplo</span>}
            {scoreLabel(item) && <span title={item.reason} className="p11-chip p11-lime">{scoreLabel(item)}</span>}</div>
          <h3><a href={signalHref(item.id)}>{item.title}</a></h3>
          <p>{item.summary || item.changed || "Detalhes disponíveis na fonte original."}</p>
          <div className="p11-news-footer">
            <span>{item.source || "Fonte não informada"}{item.sourceDate && " · " + dateLabel(item.sourceDate)}</span>
            <label className="p11-check"><input type="checkbox" checked={checked} disabled={!checked && selected.length>=2}
              aria-label={"Comparar "+item.title} onChange={()=>setSelected(previous=>checked ? previous.filter(id=>id!==item.id) : [...previous,item.id])}/> Comparar</label>
            <a className="p11-icon-link" href={signalHref(item.id)} aria-label={"Abrir "+item.title}><ArrowRight size={19} aria-hidden="true"/></a>
          </div>
        </AccentSurface>;
      })}
    </div>
    {read.data && (page>1 || read.data.next) && <div className="p11-pagination">
      <button className="crm-secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button><span>Página {page}</span>
      <button className="crm-secondary" disabled={!read.data.next} onClick={()=>setPage(page+1)}>Próxima</button>
    </div>}
  </>;
}

function SignalDetail({id, startInsight}:{id:string;startInsight:boolean}) {
  const read=useWorkspaceQuery<RadarDetail>(radarApi({novidade:id}),"Não foi possível abrir a novidade.");
  const [dialog,setDialog]=useState<"insight"|"nota"|undefined>(startInsight ? "insight" : undefined);
  const [notice,setNotice]=useState<OriginLink>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const captureKey=useRef("");
  const item=read.data?.item;
  async function saveMaterial() {
    if (!item || busy) return;
    setBusy(true);setError("");
    try {
      const receipt=await writeWorkspace<{href:string}>("/api/radar",{action:"material",origin:{kind:"signal",id,version:item.revision}},"Não foi possível guardar a referência.");
      setNotice({title:"Abrir referência na Biblioteca",href:receipt.href});read.refresh();
    } catch(problem) {setError(workspaceError(problem,"Não foi possível guardar a referência.").message);}
    finally {setBusy(false);}
  }
  async function saveNote(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || busy) return;
    const input=new FormData(event.currentTarget);
    const text=String(input.get("note") || "").trim();
    if (!text) {setError("Escreva uma observação para guardar.");return;}
    setBusy(true);setError("");
    captureKey.current ||= crypto.randomUUID();
    try {
      const receipt=await writeWorkspace<{id:string}>("/api/caixa-de-entrada",{id:captureKey.current,
        body:text,kind:"Nota",url:new URL(signalHref(item.id),location.origin).href,company:null,tags:["Radar"],attachmentIds:[]},"Não foi possível guardar a observação.");
      setNotice({title:"Abrir sua observação na Caixa de entrada",href:captureHref(receipt.id)});setDialog(undefined);captureKey.current="";
    } catch(problem) {setError(workspaceError(problem,"Não foi possível guardar a observação.").message);}
    finally {setBusy(false);}
  }
  const data=read.data;
  const original=externalHref(item?.url);
  return <>
    <a className="p11-back" href="/radar"><ArrowLeft size={17} aria-hidden="true"/>Radar de novidades</a>
    <FlowError problem={read.error?.message} retry={read.refresh}/>
    {read.loading && !item && <p role="status">Abrindo novidade…</p>}
    {item && data && <>
      <FlowHeading icon={Radar} title={item.title} subtitle="Resumo, fonte e possibilidades para a equipe."/>
      <div className="p11-two-columns">
        <div className="p11-stack">
          <AccentSurface className="p11-card p11-signal-toolbar" tone="quiet">
            <div className="p11-meta"><strong>{item.source || "Fonte não informada"}</strong>
              {item.sourceDate && <span><CalendarDays size={16} aria-hidden="true"/>{dateLabel(item.sourceDate)}</span>}
              {item.example && <span className="p11-chip p11-example">Exemplo</span>}
              {scoreLabel(item) && <span title={item.reason} className="p11-chip p11-lime">{scoreLabel(item)}</span>}</div>
            {item.theme && <span className="p11-chip">{item.theme}</span>}
            <div className="p11-actions">
              <a className="crm-primary" href={newExperimentHref({origem:id})}><FlaskConical size={17} aria-hidden="true"/>Criar experimento</a>
              <button className="crm-secondary" type="button" onClick={()=>setDialog("insight")}><Lightbulb size={17} aria-hidden="true"/>Salvar insight</button>
              <button className="crm-secondary" type="button" disabled={busy} onClick={()=>void saveMaterial()}><BookOpen size={17} aria-hidden="true"/>{busy && !dialog ? "Guardando…" : "Guardar na Biblioteca"}</button>
            </div>
            {!dialog && <FlowError problem={error}/>}
            {notice && <p className="p11-feedback" role="status"><a href={notice.href}>{notice.title}<ArrowUpRight size={15} aria-hidden="true"/></a></p>}
          </AccentSurface>
          <FlowCard title="Resumo rápido" icon={FileText}>
            <p>{item.summary || "A fonte ainda não forneceu um resumo."}</p>{item.changed && item.changed!==item.summary && <p>{item.changed}</p>}
          </FlowCard>
          <FlowCard title="Por que isso importa" icon={Zap}>
            <p>{item.why || "O impacto para a equipe ainda precisa ser avaliado."}</p>
            {item.impact && <p className="p11-subtle">Impacto potencial · {item.impact}</p>}
            {item.risks && <p className="p11-subtle">{item.risks}</p>}
          </FlowCard>
          {item.opportunity && <FlowCard title="O que a EBA pode fazer com isso" icon={Target}><p>{item.opportunity}</p></FlowCard>}
          <FlowCard title="Notas e observações" icon={ClipboardList}>
            <p className="p11-subtle">Guarde uma observação pessoal na sua Caixa de entrada, com o link desta novidade.</p>
            <button type="button" className="crm-secondary" onClick={()=>{setError("");setDialog("nota");}}><Plus size={17} aria-hidden="true"/>Adicionar observação</button>
          </FlowCard>
        </div>
        <aside className="p11-stack" aria-label="Contexto da novidade">
          <FlowCard title="Origem" icon={Link2}>
            <div className="p11-source-cover"><Globe size={32} aria-hidden="true"/><strong>{item.source || "Publicação externa"}</strong></div>
            <p className="p11-subtle">Informação externa{item.reason && " · " + item.reason}</p>
            {original && <a className="crm-secondary" href={original} target="_blank" rel="noreferrer"><ArrowUpRight size={17} aria-hidden="true"/>Abrir fonte original</a>}
          </FlowCard>
          <FlowCard title="Próximos passos sugeridos" icon={Target}>
            {item.next ? <p>{item.next}</p> : <p>Revise a fonte e identifique uma hipótese que a equipe possa medir.</p>}
            <a className="p11-inline" href={compareHref([id])}>Comparar com outra novidade <ArrowRight size={15} aria-hidden="true"/></a>
          </FlowCard>
          <FlowCard title="Registros relacionados" icon={BookOpen}>
            {data.materials.length+data.insights.length+data.tests.length===0 && <p className="p11-subtle">Os vínculos aparecem aqui quando você guarda uma referência, um insight ou um teste.</p>}
            <FlowLinks items={data.materials} label="Materiais"/><FlowLinks items={data.insights} label="Insights"/><FlowLinks items={data.tests} label="Experimentos"/>
            {item.status && <p><span className="p11-chip p11-lime">{item.status}</span> <a className="p11-inline" href={"/radar?"+new URLSearchParams({analise:id})+"#radar"}>Abrir análise</a></p>}
          </FlowCard>
        </aside>
      </div>
      {dialog==="insight" && <InsightDialog initialTitle={item.title} origin={{kind:"signal",id,version:item.revision}} sourceTitle={item.title}
        close={()=>setDialog(undefined)} saved={href=>{setDialog(undefined);setNotice({title:"Abrir insight salvo",href});read.refresh();}}/>}
      {dialog==="nota" && <ProjectDialog title="Adicionar observação" close={()=>setDialog(undefined)} busy={busy} drawer>
        <form className="p11-form p11-dialog-content" onSubmit={saveNote}>
          <label>Observação pessoal<textarea name="note" rows={6} required maxLength={12000}/></label>
          <FlowError problem={error}/><button className="crm-primary" disabled={busy}>{busy ? "Guardando…" : "Guardar na Caixa de entrada"}</button>
        </form>
      </ProjectDialog>}
    </>}
  </>;
}

const criteria = [
  ["source","Fonte"],["sourceDate","Data"],["summary","Resumo"],["impact","Impacto potencial"],["opportunity","Aplicação"],["risks","Riscos"],["reason","Relevância"],
] as const;

function Comparison({params}:{params:URLSearchParams}) {
  const [a,setA]=useState(params.get("a") || ""), [b,setB]=useState(params.get("b") || "");
  const [search,setSearch]=useState("");
  const term=useDeferredValue(search);
  const [selected,setSelected]=useState<readonly string[]>(["source","summary","impact","opportunity"]);
  const left=useWorkspaceQuery<RadarDetail>(a ? radarApi({novidade:a}) : "","Primeira novidade indisponível.");
  const right=useWorkspaceQuery<RadarDetail>(b ? radarApi({novidade:b}) : "","Segunda novidade indisponível.");
  const feed=useWorkspaceQuery<RadarFeed>(radarApi({q:term}),"Não foi possível buscar novidades.");
  const items=new Map([left.data?.item,right.data?.item,...(feed.data?.items || [])].filter(item=>item!==undefined).map(item=>[item.id,item]));
  const comparison=left.data && right.data ? [left.data.item,right.data.item] : undefined;
  const options=(exclude:string)=>[...items.values()].filter(item=>item.id!==exclude).map(item=><option key={item.id} value={item.id}>{item.title}</option>);
  return <>
    <FlowHeading icon={ChartNoAxesCombined} title="Comparativo" subtitle="Coloque duas novidades lado a lado pelos critérios úteis para a sua decisão."/>
    <FlowCard title="Novidades e critérios" icon={SlidersHorizontal}>
      <div className="p11-form p11-compare-select">
        <label>Buscar nas opções<input type="search" value={search} maxLength={120} onChange={e=>setSearch(e.target.value)}/></label>
        <label>Primeira novidade<select value={a} onChange={e=>setA(e.target.value)}><option value="">Selecione</option>{options(b)}</select></label>
        <label>Segunda novidade<select value={b} onChange={e=>setB(e.target.value)}><option value="">Selecione</option>{options(a)}</select></label>
      </div>
      <div className="p11-meta" role="group" aria-label="Critérios do comparativo">{criteria.map(([key,label])=><label className="p11-check p11-chip" key={key}>
        <input type="checkbox" checked={selected.includes(key)} onChange={()=>setSelected(values=>values.includes(key) ? values.filter(value=>value!==key) : [...values,key])}/>{label}</label>)}</div>
    </FlowCard>
    <FlowError problem={left.error?.message || right.error?.message || feed.error?.message}/>
    {comparison ? <div className="p11-comparison">
      <table><thead><tr><th scope="col">Critério</th>{comparison.map(item=><th scope="col" key={item.id}>
        <a href={signalHref(item.id)}>{item.title}</a></th>)}</tr></thead>
      <tbody>{criteria.filter(([key])=>selected.includes(key)).map(([key,label])=><tr key={key}><th scope="row">{label}</th>
        {comparison.map(item=><td key={item.id}>{item[key] ? key==="sourceDate" ? dateLabel(item[key]) : item[key] : "Sem informação"}</td>)}</tr>)}</tbody></table>
    </div> : <p className="p11-empty">Selecione duas novidades para ver a comparação.</p>}
  </>;
}

function Insights({focus,params}:{focus:string;params:URLSearchParams}) {
  const read=useWorkspaceQuery<{items:RadarInsight[]}>(radarApi({vista:"insights"}),"Não foi possível carregar os insights.");
  const [search,setSearch]=useState("");
  const [open,setOpen]=useState(params.has("ata"));
  const origin=useWorkspaceQuery<{origin:Origin;title:string}>(params.has("ata")
    ? radarApi({ata:params.get("ata") || "",conta:params.get("conta") || "",versao:params.get("versao") || ""}) : "","Ata indisponível.");
  const [focused,setFocused]=useState(focus);
  const visible=(read.data?.items || []).filter(row=>normalize([row.title,row.text,row.destination].join(" ")).includes(normalize(search)));
  const current=visible.find(row=>row.id===focused);
  const rows=current ? [current,...visible.filter(row=>row.id!==focused)] : visible;
  return <>
    <FlowHeading icon={Lightbulb} title="Banco de insights" subtitle="Recupere ideias e aprendizados para aplicar em outros trabalhos."
      action={<button type="button" className="crm-primary" onClick={()=>setOpen(true)}><Plus size={18} aria-hidden="true"/>Novo insight</button>}/>
    <label className="p11-search"><span className="sr-only">Buscar insight</span><Search size={18} aria-hidden="true"/>
      <input placeholder="Buscar insight…" type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <FlowError problem={read.error?.message} retry={read.refresh}/>
    {read.loading && <p role="status">Carregando insights…</p>}
    {!read.loading && !read.error && !rows.length && <p className="p11-empty">Nenhum insight encontrado.</p>}
    <div className="p11-feed">{rows.map(row=><AccentSurface key={row.id} className="p11-news" tone="quiet" data-highlight={row.id===focused || undefined}>
      <div className="p11-meta"><span className="p11-chip p11-lime">{row.destination}</span>{row.example && <span className="p11-chip p11-example">Exemplo</span>}</div>
      <h3><a href={insightHref(row.id)}>{row.title}</a></h3><p className="p11-prose">{row.text}</p>
      <p className="p11-subtle">{dateLabel(row.date)}</p>{row.sourceLink && <FlowLinks items={[row.sourceLink]} label="Origem"/>}
    </AccentSurface>)}</div>
    {origin.loading && <p role="status">Carregando origem…</p>}
    <FlowError problem={origin.error?.message}/>
    {open && !origin.loading && !origin.error && <InsightDialog origin={origin.data?.origin} sourceTitle={origin.data?.title} close={()=>setOpen(false)} saved={href=>{
      const target=new URL(href,location.origin).searchParams.get("insight");
      setFocused(target || "");setOpen(false);setSearch("");read.refresh();
    }}/>}
  </>;
}

export function RadarWorkspace({params,legacyTab}:{params:URLSearchParams;legacyTab:string}) {
  const view=params.get("vista") || (legacyTab==="compare" ? "comparativo" : legacyTab==="insights" ? "insights" : "");
  const id=params.get("novidade") || "";
  const tabs=[["Novidades","/radar",Radar],["Comparativo","/radar?vista=comparativo",ChartNoAxesCombined],["Banco de insights","/radar?vista=insights",Lightbulb]] as const;
  const current=view==="comparativo" ? tabs[1] : view==="insights" ? tabs[2] : tabs[0];
  return <WorkspaceShell current={current[1]} title={current[0]}>
    <div className="p11-workspace">
      <nav className="p11-tabs" aria-label="Inteligência">{tabs.map(([label,href,Icon])=><a key={href} href={href} aria-current={current[1]===href ? "page" : undefined}><Icon size={17} aria-hidden="true"/>{label}</a>)}</nav>
      {view==="comparativo" ? <Comparison params={params}/> : view==="insights" ? <Insights params={params} focus={params.get("insight") || ""}/> : id ? <SignalDetail key={id} id={id} startInsight={params.get("acao")==="insight"}/> : <Feed/>}
    </div>
  </WorkspaceShell>;
}
