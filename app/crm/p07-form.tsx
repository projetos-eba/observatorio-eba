"use client";

import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CalendarDays, Check, Eye, Handshake, Layers3, Mail, Plus, RefreshCw, Target, Trash2, Users } from "lucide-react";
import { TemplateApply } from "../configuracoes/template-apply";
import { FormHeading, FormSteps, SelectionCards, useWorkspaceDialog } from "../workspace/form-patterns";
import { offsetDay, dateLabel, today, type State } from "./model";
import { channels, goals, programSchema, reactivationApi, template, type ReactivationCommand, type ReactivationDraft } from "./p07-model";

export async function p07Request<T>(query: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(reactivationApi + "?" + new URLSearchParams(query), { cache:"no-store", signal });
  if (!response.ok) {
    const data = await response.json().catch(() => null) as {error?:string}|null;
    throw Error(data?.error || "Não foi possível carregar a reativação.");
  }
  return response.json();
}
export async function p07Save<T>(command: ReactivationCommand): Promise<T> {
  const response = await fetch(reactivationApi, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(command) });
  const data = await response.json() as T & {error?:string};
  if (!response.ok) throw Error(data.error || "Não foi possível salvar.");
  return data;
}
export type DraftRecord = { id: string; revision: number; draft: ReactivationDraft };
export const wizardSteps = ["Configuração básica", "Etapas e mensagens", "Intervalos e regras", "Revisão e criação"] as const;

export function SequenceWizard({ state, selection, saved, close, refresh, available }: {
  available: {id:string;name:string;channels:(typeof channels)[number][]}[]; state: State; selection: string[]; saved?: DraftRecord; close: () => void; refresh: () => void;
}) {
  const titleId = useId();
  const dialog = useWorkspaceDialog("h2");
  const [id] = useState(() => saved?.id ?? crypto.randomUUID());
  const [draft, setDraft] = useState<ReactivationDraft>(() => saved?.draft ?? {
    step:0, companies:selection, program:{ title:"", goal:goals[0], owner:state.me, firstDay:today(), steps:template(goals[0],channels.find(c=>available.every(item=>item.channels.includes(c)))??"E-mail") },
  });
  const [revision, setRevision] = useState(saved?.revision ?? 0);
  const [modelEdited, setModelEdited] = useState(!!saved);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [issue, setIssue] = useState("");
  const [results, setResults] = useState<{ company:string; id?:string; error?:string }[]>([]);
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const { step, program, companies } = draft;
  const selected = available.filter(item=>companies.includes(item.id));
  const counts = selected.filter(item=>program.steps.every(({channel})=>item.channels.includes(channel)));
  const eligible = new Set(counts.map(item=>item.id));
  const companyName = (id: string) => state.companies.find((c) => c.id===id)?.name ?? "Conta selecionada";
  const update = <K extends keyof typeof program>(key: K, value: (typeof program)[K]) => {
    setDraft({ ...draft, program:{ ...program,[key]:value } });
    setIssue("");
  };
  type Stage = typeof program.steps[number];
  const editStep = (index: number, change: Partial<Stage>) => {
    update("steps",program.steps.map((item,i)=>i===index?{...item,...change}:item));
    setModelEdited(true);
  };
  const moveStep = (index: number, delta: number) => {
    const next = [...program.steps];
    [next[index],next[index+delta]]=[next[index+delta],next[index]];
    update("steps",next);
    setModelEdited(true);
  };
  async function persist(current: ReactivationDraft) {
    const result = await p07Save<{revision:number}>({ action:"draft", id, revision, draft:current });
    setRevision(result.revision);
    setNotice("Rascunho salvo");
    return result.revision;
  }
  async function submit(action: "next"|"back"|"close"|"start") {
    if (busy) return;
    if (action==="close" && (results.length || !revision && !program.title.trim() && step===0 && !modelEdited)) { refresh(); close(); return; }
    if (action==="next" && step===0 && (!program.title.trim() || !companies.length)) {
      setIssue("Informe o nome e selecione pelo menos uma conta elegível."); return;
    }
    if (action==="next" && step===1 && program.steps.some((item)=>!item.label.trim()||!item.message.trim())) {
      setIssue("Preencha o nome e a mensagem de cada etapa."); return;
    }
    if (action==="next" && step===2 && program.firstDay<today()) { setIssue("Escolha hoje ou uma data futura."); return; }
    if (action==="start" && (!programSchema.safeParse(program).success || !companies.length || program.firstDay<today())) {
      setIssue("Revise os campos e a data antes de iniciar."); return;
    }
    setBusy(true); setIssue("");
    try {
      const next = { ...draft, step:action==="next"?step+1:action==="back"?step-1:step };
      const number = await persist(next);
      if (action==="close") { refresh(); close(); }
      else if (action==="start") {
        const data = await p07Save<{results:typeof results}>({ action:"start", id, revision:number });
        setResults(data.results);
        refresh();
      } else {
        setDraft(next);
        requestAnimationFrame(()=>stepTitle.current?.focus());
      }
    } catch (problem) { setIssue(problem instanceof Error ? problem.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  return <dialog className="crm-modal p07-wizard" ref={dialog} aria-labelledby={titleId}
    onCancel={(event)=>{event.preventDefault(); void submit("close");}}>
    <FormHeading id={titleId} icon={RefreshCw} title="Criar sequência de reativação"
      description="Prepare a abordagem e defina o ritmo dos retornos." busy={busy} close={()=>void submit("close")} />
    <form onSubmit={(event)=>{event.preventDefault();void submit(step===3?"start":"next");}}>
      <div className="p07-wizard-main">
        <FormSteps steps={wizardSteps} current={step} title="Etapas da sequência" />
        <p className="p07-saved" role="status">{notice}</p>
        {results.length ? <section className="p06-panel" data-eba-surface="soft-light">
          <h3 tabIndex={-1}>Resultado da ativação</h3>
          <ul className="p07-result">{results.map((item)=><li key={item.company}><strong>{companyName(item.company)}</strong>
            <span>{item.error ?? "Sequência iniciada"}</span></li>)}</ul>
        </section> : <div className="p07-wizard-layout">
          <fieldset className="p07-fields p06-step" disabled={busy}>
            <h3 ref={stepTitle} tabIndex={-1}>{wizardSteps[step]}</h3>
            {step===0 && <>
              <section className="p06-panel p07-fields" data-eba-surface="soft-light">
                <h4><Target size={20} /> Identificação e objetivo</h4>
                <label>Nome da sequência<input maxLength={60} value={program.title} placeholder="Ex. Retomada de clientes de conteúdo" onChange={(e)=>update("title",e.target.value)} /></label>
                <SelectionCards compact legend="Objetivo" value={program.goal}
                  items={goals.map((label,index)=>({value:label,label,icon:[Handshake,Layers3,CalendarDays][index]}))}
                  onChange={(goal)=>{const target=goal as typeof program.goal; setDraft({...draft,program:{...program,goal:target,
                    steps:modelEdited?program.steps:template(target,program.steps[0].channel)}});}} />
              </section>
              <section className="p06-panel p07-fields" data-eba-surface="soft-light">
                <h4><Users size={20} /> Público e responsável</h4>
                <label>Responsável<select value={program.owner} onChange={(e)=>update("owner",e.target.value)}>
                  {state.members.filter(({id})=>state.admin || id===state.me).map(({id,name})=><option key={id} value={id}>{name}</option>)}
                </select></label>
                <span className="p06-tag">{companies.length} {companies.length===1?"conta selecionada":"contas selecionadas"}</span>
                <ul className="p07-selected">{companies.map((company)=><li key={company}>{companyName(company)}
                  <button className="operation-action" type="button" onClick={()=>setDraft({...draft,companies:companies.filter((item)=>item!==company)})}>Retirar<span className="sr-only"> {companyName(company)}</span></button>
                </li>)}</ul>
              </section>
            </>}
            {step===1 && <>
              <section className="p06-panel p07-fields" data-eba-surface="soft-light">
                <h4><Layers3 size={20} /> Modelo de abordagem</h4>
                <label>Modelo<select value="" onChange={(e)=>{if (!e.target.value) return; update("steps",e.target.value==="blank"
                  ?[{label:"",message:"",days:3,channel:program.steps[0].channel}]:template(program.goal,program.steps[0].channel)); setModelEdited(true);}}>
                  <option value="">Escolher um modelo</option><option value="standard">Reaproximação em três etapas</option><option value="blank">Em branco</option>
                </select></label>
                <TemplateApply kind="sequence" apply={model=>{
                  const channel=program.steps[0].channel;
                  update("steps",model.stages.map(item=>({label:item.title,message:item.message,days:item.days,channel})));
                  setModelEdited(true);
                }}/>
                {modelEdited && <p>Escolher outro modelo substitui as etapas deste rascunho.</p>}
              </section>
              {program.steps.map((item,index)=><section key={index} className="p06-panel p07-fields" data-eba-surface="soft-light">
                <div className="p07-panel-heading"><h4><Mail size={19} /> Etapa {index+1}</h4>
                  <div className="p07-icon-group">
                    <button type="button" className="p06-icon" aria-label={"Subir etapa "+(index+1)} disabled={index===0} onClick={()=>moveStep(index,-1)}><ArrowUp size={16} /></button>
                    <button type="button" className="p06-icon" aria-label={"Descer etapa "+(index+1)} disabled={index===program.steps.length-1} onClick={()=>moveStep(index,1)}><ArrowDown size={16} /></button>
                    <button type="button" className="p06-icon" aria-label={"Remover etapa "+(index+1)} disabled={program.steps.length===1} onClick={()=>{update("steps",program.steps.filter((_,i)=>i!==index));setModelEdited(true);}}><Trash2 size={16} /></button>
                  </div>
                </div>
                <div className="p07-two"><label>Nome da etapa<input maxLength={90} value={item.label} onChange={(e)=>editStep(index,{label:e.target.value})} /></label>
                  <label>Canal<select value={item.channel} onChange={(e)=>editStep(index,{channel:e.target.value as Stage["channel"]})}>
                    {channels.map((item)=><option key={item}>{item}</option>)}</select></label></div>
                <label>Mensagem<textarea value={item.message} maxLength={1500} rows={3} onChange={(e)=>editStep(index,{message:e.target.value})} /></label>
              </section>)}
              {program.steps.length<8 && <button className="crm-secondary" type="button" onClick={()=>{update("steps",[...program.steps,{label:"",channel:program.steps[0].channel,message:"",days:3}]);setModelEdited(true);}}><Plus size={16} /> Adicionar etapa</button>}
            </>}
            {step===2 && <section className="p06-panel p07-fields" data-eba-surface="soft-light">
              <h4><CalendarDays size={20} /> Ritmo da sequência</h4>
              <label>Primeira abordagem<input type="date" min={today()} required value={program.firstDay} onChange={(e)=>{if(e.target.value) update("firstDay",e.target.value);}} /></label>
              {program.steps.slice(1).map((item,index)=><div key={index} className="p07-interval">
                <label>Intervalo antes de {item.label||"Etapa "+(index+2)}
                  <input aria-label={"Ajustar intervalo da etapa "+(index+2)} type="range" min={1} max={90} value={item.days} onChange={(e)=>editStep(index+1,{days:Number(e.target.value)})} />
                </label>
                <label>Dias corridos<input type="number" min={1} max={90} value={item.days} onChange={(e)=>editStep(index+1,{days:Math.min(90,Math.max(1,Number(e.target.value)))})} /></label>
              </div>)}
              <p>O intervalo conta a partir da tentativa registrada. Uma resposta encerra os retornos da sequência.</p>
            </section>}
            {step===3 && <section className="p06-panel p07-fields" data-eba-surface="soft-light">
              <h4><Check size={20} /> Revisão antes de iniciar</h4>
              <p>Confira as contas, os canais e as datas. A equipe fará cada contato manualmente.</p>
              <ul className="p07-selected">{companies.map((company)=><li key={company}>{companyName(company)}<span>{eligible.has(company)?"Canais autorizados":"Sem autorização para todos os canais"}</span></li>)}</ul>
              <p>Canais da sequência: {[...new Set(program.steps.map(({channel})=>channel))].join(", ")}.</p>
              <p>{eligible.size} de {companies.length} contas podem iniciar com os canais escolhidos.</p>
            </section>}
          </fieldset>
          <aside className="p06-panel p07-preview" data-eba-surface="soft-light" aria-label="Prévia da sequência">
            <h3><Eye /> Prévia da sequência</h3>
            <ol>{program.steps.map((item,index)=>{
              const elapsed=program.steps.slice(1,index+1).reduce((sum,previous)=>sum+previous.days,0);
              return <li key={index}><small>Dia {elapsed+1} · {dateLabel(offsetDay(program.firstDay,elapsed))}</small>
                <strong>{item.label||"Etapa "+(index+1)}</strong><span>{item.channel}</span><p>{item.message||"Mensagem a definir"}</p></li>;
            })}</ol>
          </aside>
        </div>}
        {issue && <p className="crm-error" role="alert">{issue}</p>}
      </div>
      <footer className="p07-footer">
        <button type="button" className="crm-secondary" disabled={busy} onClick={()=>void submit("close")}>{results.length?"Fechar":"Salvar e sair"}</button>
        <div>{!results.length && step>0 && <button type="button" className="crm-secondary" disabled={busy} onClick={()=>void submit("back")}><ArrowLeft size={16} /> Voltar</button>}
          {!results.length && <button className="crm-primary" disabled={busy}>{step===3?"Iniciar sequência":"Avançar"} <ArrowRight size={17} /></button>}</div>
      </footer>
    </form>
  </dialog>;
}
