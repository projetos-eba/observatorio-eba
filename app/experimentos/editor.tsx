"use client";

import { TemplateApply } from "../configuracoes/template-apply";
import { useDeferredValue, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, BookOpen, CalendarDays, ChartNoAxesCombined, ClipboardCheck, FlaskConical,
  Layers3, Link2, Save, Target, Video, Workflow } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { useWorkspaceQuery } from "../workspace/use-query";
import { dateLabel } from "../crm/model";
import { FlowError, FlowHeading } from "../radar/ui";
import { experimentHref, materialHref, pointerKey, signalHref, type Pointer, type RadarSignal } from "../radar/flow-model";
import type { RecordGroup } from "../workspace/records";
import { contexts, type Experiment, type ExperimentData } from "./model";

const templates = [
  {label:"Tempo de produção", context:"Conteúdo", variable:"Processo de produção", metric:"Tempo médio por peça"},
  {label:"Conversão comercial", context:"Comercial", variable:"Abordagem de contato", metric:"Taxa de resposta"},
  {label:"Uso de material", context:"Biblioteca", variable:"Forma de organizar a referência", metric:"Tempo para encontrar o material"},
] as const;
const icons = [Video,ChartNoAxesCombined,BookOpen,Workflow];
const steps = [["hipotese","Hipótese"],["variavel","Variável"],["metrica","Métrica"],["periodo","Período"],["revisao","Revisão"]] as const;

type Fields = {
  title:string; context:typeof contexts[number]; hypothesis:string; variable:string; metric:string; objective:string; theme:string;
  methodology:string; startDate:string; endDate:string; reviewDate:string; owner:string; recordId:string; company:string; project:string;
  variants?: {a:string;b:string}; reference?:Pointer; parent?:Pointer; repeat?:"Repetir"|"Ajustar";
};
type Seed = { item?:Experiment; repeat?:Fields["repeat"]; source?:RadarSignal; material?:{reference:Pointer;title:string}; };

export type Save = (id:string, revision:number, change:Record<string,unknown>, command:string)=>Promise<boolean>;

function initial({item,repeat,source,material}:Seed, data:ExperimentData):Fields {
  return {
    title:item?.title || source?.title || material?.title || "", context:item?.context || "Conteúdo",
    hypothesis:item?.hypothesis || "",variable:item?.variable || "",metric:item?.metric || "",
    objective:item?.objective || "",theme:item?.theme || source?.theme || "",methodology:item?.methodology || "",
    startDate:repeat ? "" : item?.startDate || "",endDate:repeat ? "" : item?.endDate || "",reviewDate:repeat ? "" : item?.reviewDate || "",
    owner:item?.owner || data.me,recordId:item?.recordId || source?.id || "",company:item?.company || "",project:item?.project || "",
    variants:item?.variants, reference:item?.reference || material?.reference, parent:repeat && item ? {id:item.id,version:item.revision} : item?.parent,
    repeat:repeat || item?.repeat,
  };
}

export function ExperimentEditor({seed,data,busy,error,onSave}:{
  seed:Seed; data:ExperimentData; busy:boolean; error:string; onSave:Save;
}) {
  const {item,repeat,source,material}=seed;
  const editing=!!item && !repeat;
  const key="hub:p11:draft:"+JSON.stringify([data.me,item?.id,item?.revision,repeat,source?.id,material?.reference.id]);
  const [draft,setDraft]=useState(()=>{
    try {
      const saved=sessionStorage.getItem(key);
      if (saved) return JSON.parse(saved) as { id:string;fields:Fields; signature?:string; command?:string };
    } catch {}
    return {id:editing ? item.id : "",fields:initial(seed,data)};
  });
  const {fields}=draft;
  const [validation,setValidation]=useState("");
  const [search,setSearch]=useState("");
  const [referenceName,setReferenceName]=useState("");
  const term=useDeferredValue(search.trim());
  const read=useWorkspaceQuery<{groups:RecordGroup[]}>(!fields.reference && term.length>=2
    ? "/api/busca?"+new URLSearchParams({modo:"global",tipo:"material",q:term}) : "","Não foi possível buscar referências.");
  const lookup=useWorkspaceQuery<{reference:Pointer;title:string}>(referenceName ? "/api/experimentos?referencia="+encodeURIComponent(referenceName) : "", "Material indisponível.");
  const stable=useRef(draft);
  function persist(next:typeof draft) {
    stable.current=next;setDraft(next);
    try { sessionStorage.setItem(key,JSON.stringify(next)); } catch {}
  }
  function change(patch:Partial<Fields>) {
    persist({...stable.current,fields:{...stable.current.fields,...patch}});
    setValidation("");
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const submitter=(event.nativeEvent as SubmitEvent).submitter;
    const start=submitter?.getAttribute("value")==="start" || (editing && item.status==="Em andamento");
    if (start && (!fields.hypothesis.trim() || !fields.variable.trim() || !fields.metric.trim() || !fields.startDate || !fields.endDate || !fields.reviewDate)) {
      setValidation("Preencha hipótese, variável, métrica, período e revisão antes de iniciar.");
      return;
    }
    const chosen=fields.reference || (referenceName && lookup.data?.reference || undefined);
    const action={action:"plan",data:{ ...fields,reference:chosen,status:start ? "Em andamento" : "Planejado" }};
    const signature=JSON.stringify(action);
    const id=stable.current.id || crypto.randomUUID();
    const command=stable.current.signature===signature && stable.current.command || crypto.randomUUID();
    persist({...stable.current,id,signature,command});
    if (await onSave(id,editing ? item.revision : 0,action,command)) {
      try {sessionStorage.removeItem(key);} catch {}
      location.assign(experimentHref(id));
    }
  }
  const ref=fields.reference || (referenceName && lookup.data?.reference || undefined);
  const refTitle=ref && (material?.title || lookup.data?.title || data.references[pointerKey(ref)]?.title);
  const sourceTitle=source?.title || data.signals.find(value=>value.id===fields.recordId)?.title || fields.recordId;
  const owner=data.members.find(member=>member.id===fields.owner)?.title;
  const locked=editing && !!item.flow || !!repeat;
  return <>
    <a className="p11-back" href={editing ? experimentHref(item.id) : "/experimentos"}><ArrowLeft size={17} aria-hidden="true"/>Memória de experimentos</a>
    <FlowHeading icon={FlaskConical} title={editing ? "Editar experimento" : repeat ? repeat+" experimento" : "Criar experimento"}
      subtitle="Defina o que testar, como medir e quando revisar."/>
    <nav aria-label="Seções do experimento" className="p11-stepper">
      {steps.map(([id,label],i)=><a href={"#p11-"+id} key={id}><span>{i+1}</span>{label}</a>)}
    </nav>
    <form className="p11-two-columns p11-editor" onSubmit={save}>
      <div className="p11-stack">
        <AccentSurface className="p11-card" id="p11-hipotese" tone="quiet">
          <h2><Target size={22} aria-hidden="true"/>Hipótese</h2>
          <label className="p11-label">Contexto do experimento</label>
          <div className="p11-context" role="group" aria-label="Contexto do experimento">
            {contexts.map((context,i)=>{
              const Icon=icons[i];
              return <button className="p11-context-option" key={context} type="button" aria-pressed={fields.context===context} onClick={()=>change({context})}>
                <Icon size={22} aria-hidden="true"/><strong>{context}</strong></button>;
            })}
          </div>
          <div className="p11-form">
            <label>Título do experimento<input value={fields.title} onChange={e=>change({title:e.target.value})} maxLength={240} required placeholder="Ex. Um novo fluxo reduz o tempo de edição?"/></label>
            {!seed.item && <TemplateApply kind="experiment" disabled={!!fields.hypothesis.trim()} apply={model=>change({hypothesis:model.description,metric:fields.metric||model.metric})}/>}
            <label>Hipótese<textarea value={fields.hypothesis} onChange={e=>change({hypothesis:e.target.value})} rows={3} maxLength={12000} placeholder="Se mudarmos…, esperamos observar…"/></label>
            <details className="p11-disclosure">
              <summary>Objetivo, tema e modelos</summary>
              <div className="p11-form p11-field-pair">
                <label>Objetivo<input value={fields.objective} onChange={e=>change({objective:e.target.value})} maxLength={500}/></label>
                <label>Tema<input value={fields.theme} onChange={e=>change({theme:e.target.value})} maxLength={500}/></label>
              </div>
              <div className="p11-actions" aria-label="Modelos de experimento">
                {templates.map(({label,...patch})=><button type="button" className="crm-secondary" key={label} onClick={()=>change(patch)}>{label}</button>)}
              </div>
            </details>
          </div>
        </AccentSurface>
        <AccentSurface className="p11-card" id="p11-variavel" tone="quiet">
          <h2><Workflow size={21} aria-hidden="true"/>Variável</h2>
          <div className="p11-form">
            <label>O que vai mudar?<input value={fields.variable} onChange={e=>change({variable:e.target.value})} maxLength={500} placeholder="Ex. Trocar o processo de edição"/></label>
            <label className="p11-check"><input type="checkbox" checked={!!fields.variants} onChange={e=>change({variants:e.target.checked ? {a:"",b:""} : undefined})}/> Comparativo A/B</label>
            {fields.variants && <div className="p11-form p11-field-pair">
              <label>Versão A<input value={fields.variants.a} onChange={e=>change({variants:{a:e.target.value,b:fields.variants!.b}})} maxLength={500}/></label>
              <label>Versão B<input value={fields.variants.b} onChange={e=>change({variants:{a:fields.variants!.a,b:e.target.value}})} maxLength={500}/></label>
            </div>}
            <details className="p11-disclosure"><summary>Detalhar metodologia</summary>
              <label>Como será executado?<textarea value={fields.methodology} onChange={e=>change({methodology:e.target.value})} rows={3} maxLength={12000}/></label>
            </details>
          </div>
        </AccentSurface>
        <AccentSurface className="p11-card" id="p11-metrica" tone="quiet">
          <h2><ChartNoAxesCombined size={21} aria-hidden="true"/>Métrica</h2>
          <div className="p11-form"><label>O que você vai medir?<input value={fields.metric} onChange={e=>change({metric:e.target.value})} maxLength={500} placeholder="Ex. Minutos de edição por vídeo"/></label></div>
        </AccentSurface>
        <AccentSurface className="p11-card" id="p11-periodo" tone="quiet">
          <h2><CalendarDays size={21} aria-hidden="true"/>Período</h2>
          <div className="p11-form p11-field-pair">
            <label>Início<input type="date" value={fields.startDate} onChange={e=>change({startDate:e.target.value})}/></label>
            <label>Fim da observação<input type="date" min={fields.startDate || undefined} value={fields.endDate} onChange={e=>change({endDate:e.target.value})}/></label>
          </div>
        </AccentSurface>
        <AccentSurface className="p11-card" id="p11-revisao" tone="quiet">
          <h2><ClipboardCheck size={21} aria-hidden="true"/>Revisão</h2>
          <div className="p11-form p11-field-pair">
            <label>Responsável<select value={fields.owner} onChange={e=>change({owner:e.target.value})}>
              {data.members.map(member=><option value={member.id} key={member.id}>{member.title}{member.id===data.me ? " (você)" : ""}</option>)}
            </select></label>
            <label>Data de revisão<input type="date" min={fields.startDate || undefined} value={fields.reviewDate} onChange={e=>change({reviewDate:e.target.value})}/></label>
          </div>
          <details className="p11-disclosure">
            <summary>Vínculos e referências</summary>
            <div className="p11-form p11-field-pair">
              <label>Cliente<select disabled={locked || Boolean(item?.company)} value={fields.company} onChange={e=>change({company:e.target.value,project:""})}>
                <option value="">Sem cliente</option>{data.clients.map(value=><option value={value.id} key={value.id}>{value.title}</option>)}</select></label>
              <label>Projeto<select disabled={locked || Boolean(item?.project)} value={fields.project} onChange={e=>change({project:e.target.value})}>
                <option value="">Sem projeto</option>{data.projects.filter(value=>value.company===fields.company).map(value=><option value={value.id} key={value.id}>{value.title}</option>)}</select></label>
            </div>
            {ref ? <div className="p11-actions"><a className="p11-inline" href={materialHref(ref.id,ref.version)}>{refTitle || ref.id}</a>
              <button type="button" className="crm-secondary" onClick={()=>{setReferenceName("");change({reference:undefined});}}>Remover referência</button></div>
              : <div className="p11-form">
                <label>Buscar na Biblioteca EBA<input type="search" value={search} maxLength={100} onChange={e=>setSearch(e.target.value)}/></label>
                <FlowError problem={read.error?.message || (referenceName && lookup.error?.message || undefined)}/>
                <div className="p11-choice-list">{read.data?.groups.flatMap(group=>group.items).filter(value=>value.scope==="eba").map(value=>
                  <button type="button" className="crm-secondary" key={value.id} onClick={()=>setReferenceName(value.id)}>{value.title}</button>)}</div>
              </div>}
          </details>
        </AccentSurface>
        <FlowError problem={validation || error}/>
        <div className="p11-editor-footer p11-actions">
          <a href={editing ? experimentHref(item.id) : "/experimentos"} className="crm-secondary">Voltar</a>
          {(!editing || item.status==="Planejado") && <button className="crm-secondary" disabled={busy} value="draft"><Save size={17} aria-hidden="true"/>Salvar rascunho</button>}
          <button className="crm-primary" disabled={busy} value="start">{busy ? "Salvando…" : editing && item.status==="Em andamento" ? "Salvar alterações" : "Iniciar experimento"}</button>
        </div>
      </div>
      <aside className="p11-editor-rail">
        <AccentSurface className="p11-card p11-summary" tone="quiet">
          <details open>
            <summary><Layers3 size={21} aria-hidden="true"/>Resumo do experimento</summary>
            <dl>
              <div><dt>Contexto</dt><dd><span className="p11-chip p11-lime">{fields.context}</span></dd></div>
              <div><dt>Título</dt><dd>{fields.title || "Novo experimento"}</dd></div>
              {fields.hypothesis && <div><dt>Hipótese</dt><dd>{fields.hypothesis}</dd></div>}
              {fields.metric && <div><dt>Métrica</dt><dd>{fields.metric}</dd></div>}
              {fields.variants && <div><dt>Comparativo</dt><dd>A/B</dd></div>}
              {owner && <div><dt>Responsável</dt><dd>{owner}</dd></div>}
              {fields.reviewDate && <div><dt>Revisão</dt><dd>{dateLabel(fields.reviewDate)}</dd></div>}
            </dl>
            {sourceTitle && <a className="p11-inline" href={signalHref(fields.recordId)}><Link2 size={16} aria-hidden="true"/>{sourceTitle}</a>}
            {ref && <a className="p11-inline" href={materialHref(ref.id,ref.version)}><BookOpen size={16} aria-hidden="true"/>{refTitle || ref.id}</a>}
            <p className="p11-tip">Você pode salvar como rascunho e definir a medição depois.</p>
          </details>
        </AccentSurface>
      </aside>
    </form>
  </>;
}
