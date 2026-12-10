"use client";

import { useRef,useState,type FormEvent } from "react";
import { ArrowUpRight,CheckCircle2,FileDown,Link2,Save } from "lucide-react";
import { actions,pico,type Portfolio } from "../carteira/model";
import { ProjectDialog } from "../projetos/context-panel";
import type { ExperimentData } from "../experimentos/model";
import { dateLabel } from "../crm/model";
import { workspaceError,writeWorkspace } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import { anomalyChecks,providerNames,type Metric,type Source } from "./model";
import { alertStates,crmMetrics,dispositions,investigationHref,providerMetrics,showNumber,units,windows,
  type DecisionLink,type Entry,type Evidence,type ExecutiveReport,type Indicator,type IndicatorMetric,
  type Investigation,type ReportText,type Range } from "./p12-model";

type Save=(company:string,id:string,revision:number,change:Record<string,unknown>,command:string)=>Promise<boolean>;
const get=(form:FormData,key:string)=>String(form.get(key) || "").trim();
const sourceHref=(e:Evidence)=>e.source ? "/performance?"+new URLSearchParams({cliente:e.company,fonte:e.source,de:e.from,ate:e.through})+"#fonte-"+e.source : "/crm?vista=funil";
export const decisionHref=(company:string,link:DecisionLink)=>"/carteira?"+new URLSearchParams({vista:"contas",conta:company,aba:"plano",versao:String(link.version)})+"#decisao-"+link.decision;
const blankInvestigation:Omit<Investigation,"evidence">={status:"Em investigação",hypothesis:"",checklist:[],notes:"",conclusion:"",disposition:"Inconclusiva"};
const prompts=["Mudança de orçamento ou entrega","Mudança de rastreamento","Mudança na demanda ou no funil","Amostra ou cobertura insuficiente"];
const checks=["Confirmar a cobertura e a última coleta","Comparar o mesmo recorte e a mesma definição","Conferir mudanças na fonte e no CRM"];

function useReceipt() {
  const retry=useRef({key:"",id:""});
  return (change:unknown)=>{
    const key=JSON.stringify(change);
    if(retry.current.key!==key)retry.current={key,id:crypto.randomUUID()};
    return retry.current.id;
  };
}
export function Message({text,retry}:{text?:string;retry?:()=>void}) {
  return text ? <div className="p12-error" role="alert">{text}{retry && <button type="button" className="crm-secondary" onClick={retry}>Tentar novamente</button>}</div> : null;
}

export function IndicatorForm({item,accounts,sources,company,close,save,busy,error}:{
  item?:Entry<Indicator>;accounts:{id:string;name:string}[];sources:Source[];company:string;close:()=>void;save:Save;busy:boolean;error:string;
}) {
  const [account,setAccount]=useState(item?.company || company || accounts[0]?.id || "");
  const [source,setSource]=useState(item?.data.source || "");
  const [metric,setMetric]=useState<IndicatorMetric>(item?.data.metric || "opportunities");
  const [name,setName]=useState(item?.data.name || units[metric].name);
  const id=useRef(item?.id || "");
  const receipt=useReceipt();
  const available=sources.filter(row=>row.company===account);
  const selected=available.find(row=>row.id===source);
  const metrics:readonly IndicatorMetric[]=selected ? providerMetrics[selected.provider] : crmMetrics;
  const unit=metric==="spend" ? selected?.currency || "Moeda da conta" : units[metric].unit;
  function chooseMetric(next:IndicatorMetric){setMetric(next);setName(units[next].name);}
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    id.current ||= "ind-"+crypto.randomUUID();
    const change={type:"indicator",value:{name,metric,source,unit,window:get(form,"window"),direction:get(form,"direction"),
      target:Number(form.get("target")),tolerance:Number(form.get("tolerance")),minimum:Number(form.get("minimum")),active:form.get("active")==="on"}};
    if(await save(account,id.current,item?.revision || 0,change,receipt(change)))close();
  }
  return <ProjectDialog title={item ? "Editar indicador" : "Configurar indicador e meta"} close={close} drawer busy={busy}>
    <form className="p12-form" onSubmit={submit}>
      <label>Cliente<select value={account} disabled={!!item} onChange={e=>{setAccount(e.target.value);setSource("");chooseMetric("opportunities");}}>
        {accounts.map(row=><option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
      <div className="p12-fields">
        <label>Origem<select value={source} onChange={e=>{
          const selected=available.find(row=>row.id===e.target.value);setSource(e.target.value);chooseMetric(selected ? providerMetrics[selected.provider][0] : "opportunities");
        }}><option value="">CRM comercial</option>{available.map(row=><option value={row.id} key={row.id}>{providerNames[row.provider]} · {row.name}</option>)}</select></label>
        <label>Métrica<select value={metric} onChange={e=>chooseMetric(e.target.value as IndicatorMetric)}>
          {metrics.map(key=><option value={key} key={key}>{units[key].name}</option>)}</select></label>
      </div>
      <label>Nome do indicador<input value={name} required maxLength={110} onChange={e=>setName(e.target.value)}/></label>
      <p className="p12-help">Unidade · {unit}. {units[metric].attribution}.</p>
      <div className="p12-fields">
        <label>Período<select name="window" defaultValue={item?.data.window || "30 dias"}>{windows.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Condição<select name="direction" defaultValue={item?.data.direction || "min"}><option value="min">Atingir pelo menos</option><option value="max">Manter até</option></select></label>
        <label>Meta<input type="number" name="target" min="0" max={metric==="winRate" ? "100" : "1000000000000"} step="0.01" required defaultValue={item?.data.target}/></label>
        <label>Tolerância para o alerta<input type="number" name="tolerance" min="0" step="0.01" required defaultValue={item?.data.tolerance || 0}/></label>
        <label>Amostra mínima<input type="number" name="minimum" min="0" required defaultValue={item?.data.minimum ?? (metric==="winRate" ? 20 : 0)}/></label>
      </div>
      <p className="p12-subtle">Amostra em dias com leitura. Na conversão e no ticket, conta os desfechos usados no cálculo.</p>
      <label className="p12-check"><input type="checkbox" name="active" defaultChecked={item?.data.active ?? true}/>Monitorar este indicador</label>
      <Message text={error}/><div className="p12-actions"><button type="button" className="crm-secondary" onClick={close}>Cancelar</button>
        <button className="crm-primary" disabled={busy}><Save size={17}/>{busy ? "Salvando…" : "Salvar indicador"}</button></div>
    </form>
  </ProjectDialog>;
}

export function EvidencePanel({e}:{e:Evidence}){
  return <section className="p12-evidence">
    <span className="p12-badge" data-state={e.status}>{e.status}</span>
    <h3>{e.label}</h3><p>{e.reason}</p>
    <dl className="p12-observation">
      <div><dt>Observado</dt><dd>{showNumber(e.value,e.unit)}</dd></div>
      <div><dt>{e.rule==="Desvio histórico" ? "Mediana" : "Meta"}</dt><dd>{showNumber(e.target,e.unit)}</dd></div>
      {e.threshold!==null && <div><dt>Limite de alerta</dt><dd>{showNumber(e.threshold,e.unit)}</dd></div>}
      <div><dt>Período</dt><dd>{dateLabel(e.from)} – {dateLabel(e.through)}</dd></div>
      <div><dt>Cobertura</dt><dd>{e.coverage} de {e.expectedDays} dias</dd></div>
      {e.sample!==null && <div><dt>Amostra</dt><dd>{e.sample} {e.minimum>0 && "· mínimo "+e.minimum}</dd></div>}
    </dl>
    <p className="p12-subtle">{e.rule}{e.observedThrough && " · fonte até "+dateLabel(e.observedThrough)}{e.synced && " · coleta em "+dateLabel(e.synced.slice(0,10))}</p>
    <a href={sourceHref(e)} className="p12-text-link"><Link2 size={16}/>Abrir origem dos dados</a>
  </section>;
}

export function InvestigationForm({id,item,evidence,period,close,save,busy,error,decision,readOnly,propose}:{
  id:string;item?:Entry<Investigation>;evidence:Evidence;period:Range;close:()=>void;save:Save;
  busy:boolean;error:string;decision?:DecisionLink;readOnly?:boolean;propose:()=>void;
}) {
  const initial=item?.data || blankInvestigation;
  const [status,setStatus]=useState<typeof alertStates[number]>(initial.status);
  const [showExperiments,setShowExperiments]=useState(false);
  const experiments=useWorkspaceQuery<ExperimentData>(showExperiments ? "/api/experimentos" : "","Experimentos indisponíveis.");
  const choices=experiments.data?.tests.filter(test=>test.company===evidence.company && !test.project && !test.example && test.status==="Concluído") || [];
  const currentExperiment=initial.experiment ? initial.experiment.id+":"+initial.experiment.revision : "";
  const currentTestIsListed=choices.some(test=>test.id+":"+test.revision===currentExperiment);
  const experimentHref=initial.experiment && "/experimentos?"+new URLSearchParams({teste:initial.experiment.id,versao:String(initial.experiment.revision)})+
    "#experimento-"+encodeURIComponent(initial.experiment.id);
  const receipt=useReceipt();
  const verified=(anomalyChecks as Partial<Record<Metric,string>>)[evidence.metric as Metric] || evidence.action;
  const options=[...checks,verified];
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const [test,version]=(form.has("experiment") ? get(form,"experiment") : currentExperiment).split(":");
    const change={type:"investigate",range:period,status,hypothesis:get(form,"hypothesis"),checklist:form.getAll("checks"),
      notes:get(form,"notes"),conclusion:get(form,"conclusion"),disposition:get(form,"disposition"),
      ...(test ? {experiment:{id:test,revision:Number(version)}} : {})};
    if(await save(evidence.company,id,item?.revision || 0,change,receipt(change)))close();
  }
  return <ProjectDialog title="Investigar desvio" drawer close={close} busy={busy}>
    <form className="p12-form" onSubmit={submit}>
      <EvidencePanel e={evidence}/>
      {readOnly ? <section><h3>Conclusão registrada</h3><p>{initial.conclusion || "Sem conclusão nesta versão."}</p><p>{initial.disposition}</p></section> : <>
        <div className="p12-fields">
          <label>Hipótese a verificar<select name="hypothesis" defaultValue={initial.hypothesis}><option value="">Selecione se aplicável</option>{prompts.map(item=><option key={item}>{item}</option>)}</select></label>
          <label>Situação<select aria-label="Situação" value={status} onChange={e=>setStatus(e.target.value as typeof status)}>{alertStates.map(item=><option key={item}>{item}</option>)}</select></label>
        </div>
        <section><h3>Dados necessários e checklist</h3><div className="p12-checklist">{options.map(value=><label key={value} className="p12-check">
          <input type="checkbox" name="checks" value={value} defaultChecked={initial.checklist.includes(value)}/>{value}</label>)}</div></section>
        <details onToggle={event=>{if(event.currentTarget.open)setShowExperiments(true);}}>
          <summary>Vincular evidência de um experimento</summary>
          {experiments.loading && <p role="status">Carregando experimentos…</p>}
          {experiments.error && <p className="p12-subtle">{experiments.error.message}</p>}
          {experiments.data && <label>Experimento concluído<select name="experiment" defaultValue={currentExperiment}>
            <option value="">Nenhum experimento</option>
            {currentExperiment && !currentTestIsListed && <option value={currentExperiment}>Manter versão vinculada</option>}
            {choices.map(test=><option value={test.id+":"+test.revision} key={test.id}>{test.title} · v{test.revision}</option>)}
          </select></label>}
        </details>
        <label>Observações<textarea name="notes" rows={3} maxLength={4000} defaultValue={initial.notes}/></label>
        <label>Conclusão<textarea name="conclusion" rows={3} maxLength={4000} defaultValue={initial.conclusion} required={status!=="Em investigação"}/></label>
        <label>Resultado da investigação<select name="disposition" defaultValue={initial.disposition}>{dispositions.map(value=><option key={value}>{value}</option>)}</select></label>
      </>}
      {experimentHref && <a className="p12-text-link" href={experimentHref}><Link2 size={16}/>Abrir versão do experimento</a>}
      <Message text={error}/>
      <div className="p12-actions">
        {decision ? <a href={decisionHref(evidence.company,decision)} className="crm-secondary">Abrir decisão PICO<ArrowUpRight size={16}/></a> :
          !readOnly && item?.data.status==="Resolvido" && <button type="button" className="crm-secondary" onClick={propose}>Propor decisão PICO</button>}
        {!readOnly && <button className="crm-primary" disabled={busy}><Save size={17}/>{busy ? "Salvando…" : "Salvar investigação"}</button>}
      </div>
    </form>
  </ProjectDialog>;
}

export function ProposeDecision({item,close,onDone}:{item:Entry<Investigation>;close:()=>void;onDone:()=>void}){
  const {company}=item;
  const query=useWorkspaceQuery<Portfolio>("/api/carteira?"+new URLSearchParams({conta:company}),"Carteira indisponível.");
  const profile=query.data?.profiles.find(value=>value.company===company);
  const id=useRef("");
  const pending=useRef<{body:Record<string,unknown>;signature:string} | null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [conflict,setConflict]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!query.data || !profile || busy)return;
    const form=new FormData(event.currentTarget);
    const evidence=item.data.evidence;
    const change={kind:"decision",company,title:get(form,"title"),stage:get(form,"stage"),action:get(form,"action"),reason:item.data.conclusion.slice(0,3000),
      evidence:`${evidence.label} · ${showNumber(evidence.value,evidence.unit)} · ${evidence.from} a ${evidence.through}. ${evidence.reason}`,
      step:get(form,"step"),owner:get(form,"owner"),due:get(form,"due"),radarId:"",performance:{id:item.id,revision:item.revision}};
    const signature=JSON.stringify(change);
    if(!pending.current || pending.current.signature!==signature){
      id.current=crypto.randomUUID();
      pending.current={signature,body:{id:id.current,version:query.data.version,change}};
    }
    setBusy(true);setError("");
    try{await writeWorkspace("/api/carteira",pending.current.body,"Não foi possível registrar a decisão.");onDone();}
    catch(problem){const issue=workspaceError(problem,"Não foi possível registrar a decisão.");setError(issue.message);setConflict(issue.status===409);}
    finally{setBusy(false);}
  }
  return <ProjectDialog title="Propor decisão PICO" close={close} drawer busy={busy}>
    <form className="p12-form" onSubmit={submit}>
      <p className="p12-help">A proposta entra na Carteira como decisão aberta para revisão.</p>
      <EvidencePanel e={item.data.evidence}/>
      {query.loading && <p role="status">Consultando a Carteira…</p>}
      {query.data && !profile && <Message text="Configure a conta na Carteira antes de propor uma decisão."/>}
      {query.data && profile && <>
        <label>Título<input name="title" required maxLength={240} defaultValue={"Revisar "+item.data.evidence.label}/></label>
        <div className="p12-fields">
          <label>Etapa PICO<select name="stage" defaultValue={profile.stage}>{pico.map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Proposta<select name="action">{actions.filter(value=>value!=="Arquivar").map(value=><option key={value}>{value}</option>)}</select></label>
          <label>Responsável<select name="owner" defaultValue={profile.owner} required>{query.data.members.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label>Data de revisão<input type="date" name="due" required/></label>
        </div>
        <label>Próximo passo<textarea name="step" required maxLength={3000} rows={3}/></label>
      </>}
      <Message text={error || query.error?.message} retry={conflict ? ()=>{pending.current=null;setConflict(false);query.refresh();} : undefined}/>
      <button className="crm-primary" disabled={busy || query.loading || !profile}>{busy ? "Registrando…" : "Registrar proposta na Carteira"}</button>
    </form>
  </ProjectDialog>;
}

const reportFields=[["title","Título"],["summary","Resumo executivo"],["positives","Pontos positivos"],["bottlenecks","Gargalos"],["limitations","Limitações"],["actions","Ações propostas"]] as const;
export function ReportEditor({item,admin,readOnly,close,save,busy,error}:{item:Entry<ExecutiveReport>;admin:boolean;readOnly:boolean;close:()=>void;save:Save;busy:boolean;error:string;}){
  const {id,company}=item;
  const [rev,setRev]=useState<number>();
  const history=useWorkspaceQuery<{versions:Entry<ExecutiveReport>[]}>("/api/performance/p12?"+new URLSearchParams({cliente:company,relatorio:id}),"Histórico indisponível.");
  const versions=history.data?.versions || [item];
  const editing=!readOnly && rev===undefined;
  const selected=versions.find(row=>row.revision===rev) || item;
  const {data}=selected;
  const status=data.status;
  const formRef=useRef<HTMLFormElement>(null);
  const receipt=useReceipt();
  async function update(type:string){
    const form=formRef.current;
    if(!form || busy)return;
    let change:Record<string,unknown>={type};
    if(type==="reportEdit" || type==="reportSubmit"){
      if(!form.reportValidity())return;
      const values=new FormData(form);
      change={type,value:Object.fromEntries(reportFields.map(([key])=>[key,get(values,key)])) as ReportText};
    }
    if(await save(company,id,item.revision,change,receipt({...change,revision:item.revision})))history.refresh();
  }
  const pdf="/api/performance/p12/pdf?"+new URLSearchParams({cliente:company,id,revisao:String(selected.revision)});
  return <ProjectDialog title="Relatório executivo" close={close} drawer busy={busy}>
    <form className="p12-form" ref={formRef} key={selected.revision} onSubmit={event=>{event.preventDefault();void update("reportEdit");}}>
      <div className="p12-actions"><span className="p12-badge" data-state={status}>{status}</span><label>Versão<select value={rev ?? item.revision} onChange={e=>setRev(Number(e.target.value)===item.revision ? undefined : Number(e.target.value))}>
        {versions.map(row=><option key={row.revision} value={row.revision}>v{row.revision} · {row.data.status} · {dateLabel(row.created.slice(0,10))}</option>)}</select></label></div>
      <section className="p12-evidence"><h3>{data.snapshot.account} · {dateLabel(data.snapshot.from)} a {dateLabel(data.snapshot.through)}</h3>
        <p>{data.snapshot.current.crm.entries} oportunidades · {data.snapshot.current.crm.sales} vendas ganhas · {showNumber(data.snapshot.current.crm.contracted,"BRL")} pontual contratado</p>
        <p className="p12-subtle">{data.snapshot.current.media.length} leituras por fonte · {data.snapshot.investigations.length} investigações vinculadas</p>
        {data.snapshot.weekly && <p className="p12-subtle">Revisão semanal de {dateLabel(data.snapshot.weekly.week)}</p>}
        {data.snapshot.investigations.map(item=><div className="p12-report-link" key={item.id}>
          <p>{item.conclusion}</p><a className="p12-text-link" href={investigationHref(company,item.id,item.revision)}>Investigação v{item.revision}</a>
          {item.decision && <a className="p12-text-link" href={decisionHref(company,item.decision)}>Decisão PICO</a>}
        </div>)}
      </section>
      {reportFields.map(([name,label])=><label key={name}>{label}{name==="title" ? <input name={name} defaultValue={data.text[name]} required maxLength={140} readOnly={!editing || status!=="Rascunho"}/> :
        <textarea name={name} rows={2} defaultValue={data.text[name]} maxLength={4000} readOnly={!editing || status!=="Rascunho"}/>}</label>)}
      <Message text={error || history.error?.message}/>
      <div className="p12-actions">
        {status==="Aprovado" && <a href={pdf} className="crm-primary"><FileDown size={17}/>Exportar PDF</a>}
        {editing && status==="Rascunho" && <><button className="crm-primary" disabled={busy}><Save size={17}/>Salvar texto</button>
          <button type="button" className="crm-secondary" disabled={busy} onClick={()=>void update("reportSubmit")}>Enviar à revisão</button></>}
        {editing && admin && status==="Em revisão" && <><button type="button" className="crm-primary" disabled={busy} onClick={()=>void update("reportApprove")}><CheckCircle2 size={17}/>Aprovar versão</button>
          <button type="button" className="crm-secondary" disabled={busy} onClick={()=>void update("reportReturn")}>Devolver ao rascunho</button></>}
        {editing && status==="Aprovado" && <button type="button" className="crm-secondary" disabled={busy} onClick={()=>void update("reportRevise")}>Iniciar nova versão</button>}
      </div>
    </form>
  </ProjectDialog>;
}
