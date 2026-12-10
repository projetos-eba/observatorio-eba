"use client";

import { AlertTriangle, ArrowDownRight, ArrowRight, BarChart3, CalendarDays, CircleCheck, ClipboardList, Clock3,
  Coins, Folder, Layers3, Pause, Play, Plus, Repeat2, Settings2, Wallet } from "lucide-react";
import { dateLabel, money, offsetDay } from "../crm/model";
import { AccentSurface } from "../workspace/accent-surface";
import type { Option,Task } from "./model";
import { minutesLabel,percent,type CapacityRow,type EffortRow,type FinanceRow,type P13Data,type RecordEntry,type Series } from "./p13-model";
import { formText,useWriteKey,type Write } from "./p13-forms";
import type { FormEvent } from "react";

export const executionTabs=["Operação","Capacidade","Rentabilidade"] as const;
export type ExecutionTab=typeof executionTabs[number];

export function OperationStats({tasks,day,totals,select}:{tasks:Task[];day:string;
  totals?:{today:number;week:number;overdue:number;blocked:number};select:(key:string)=>void}) {
  const items=[
    {label:"Tarefas de hoje",Icon:CalendarDays,key:"hoje",count:totals?.today??tasks.filter(item=>item.due===day&&item.status!=="Concluída").length},
    {label:"Entregas da semana",Icon:ClipboardList,key:"semana",count:totals?.week??tasks.filter(item=>item.status!=="Concluída").length},
    {label:"Atrasadas",Icon:Clock3,key:"atrasadas",count:totals?.overdue??tasks.filter(item=>item.due&&item.due<day&&item.status!=="Concluída").length},
    {label:"Bloqueadas",Icon:AlertTriangle,key:"bloqueadas",count:totals?.blocked??tasks.filter(item=>item.status==="Bloqueada").length},
  ];
  return <div className="p13-metrics">{items.map(({label,Icon,count,key})=><button className="p13-metric" data-eba-surface="soft-light" type="button"
    onClick={()=>select(key)} key={key}><span className="p13-icon"><Icon size={22} aria-hidden="true"/></span>
    <span><strong>{count}</strong><small>{label}</small></span></button>)}</div>;
}

export function RecurrencePanel({data,members,accounts,open,toggle,busy}:{
  data:P13Data;members:Option[];accounts:Option[];open:(item?:RecordEntry<Series>)=>void;
  toggle:(item:RecordEntry<Series>)=>void;busy:boolean;
}) {
  const owners=new Map(members.map(row=>[row.id,row.name]));
  const clients=new Map(accounts.map(row=>[row.id,row.name]));
  return <AccentSurface tone="quiet" className="delivery-panel p13-section" id="recorrencias">
    <header><div><h2><Repeat2 size={21}/>Tarefas recorrentes</h2><p>Configure as entregas que se repetem no calendário.</p></div>
      <button className="crm-secondary" type="button" disabled={busy} onClick={()=>open()}><Plus size={17}/>Nova recorrência</button></header>
    {data.series.length ? <ul className="p13-rows">{data.series.map(item=>{
      const context=data.projects.find(row=>row.id===item.project)?.name||clients.get(item.company);
      return <li key={item.id}><div><strong>{item.data.title}</strong>
        <p>{item.data.frequency} · {owners.get(item.data.owner)||"Responsável"}{context && " · "+context}</p></div>
        <span className="p13-badge" data-state={item.data.active ? "ok" : "attention"}>{item.data.active ? "Ativa" : "Pausada"}</span>
        <div className="p13-actions"><button className="crm-secondary" type="button" disabled={busy} onClick={()=>toggle(item)}>
          {item.data.active ? <Pause size={16}/> : <Play size={16}/>} {item.data.active ? "Pausar" : "Retomar"}</button>
          <button className="crm-secondary" type="button" disabled={busy} onClick={()=>open(item)}>Editar</button></div>
      </li>;
    })}</ul> : <p className="p13-empty-state">Nenhuma recorrência neste recorte.</p>}
  </AccentSurface>;
}

function CapacityValues({row,project=""}:{row:CapacityRow;project?:string}){
  return <dl className="p13-capacity-values">
    <div><dt>Disponíveis</dt><dd>{project ? "Por pessoa" : minutesLabel(row.available)}</dd></div>
    <div><dt>Estimadas</dt><dd>{minutesLabel(row.estimated)}</dd></div>
    <div><dt>Comprometidas</dt><dd>{minutesLabel(row.committed)}</dd></div>
    <div><dt>Realizadas</dt><dd>{minutesLabel(row.actual)}</dd></div>
  </dl>;
}

export function CapacityView({data,project,saveLegacy,newEffort,newBooking,changePolicy,editEffort,busy,error}:{
  data:P13Data;project:string;saveLegacy:Write;newEffort:()=>void;newBooking:()=>void;changePolicy:()=>void;editEffort:(item:EffortRow)=>void;busy:boolean;error:string;
}){
  const available=data.capacity.find(row=>row.id===data.me)?.available;
  async function saveAvailability(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=new FormData(e.currentTarget);
    await saveLegacy({action:"capacity",week:data.week,minutes:Math.round(60*Number(formText(form,"minutes")))});
  }
  return <div className="p13-stack">
    <AccentSurface tone="quiet" className="delivery-panel p13-section">
      <header><div><h2><BarChart3 size={22}/>Capacidade operacional</h2>
        <p>{dateLabel(data.week)} até {dateLabel(offsetDay(data.week,data.weeks*7-1))}</p></div>
        <div className="p13-actions"><button type="button" className="crm-secondary" onClick={newBooking} disabled={!data.taskChoices.length || busy}>Reservar horas</button>
          <button className="crm-primary" type="button" onClick={newEffort} disabled={!data.taskChoices.length || busy}><Plus size={17}/>Registrar esforço</button></div></header>
      <CapacityValues row={data.totals} project={project}/>
      {!project && data.weeks===1 && <form className="p13-availability" onSubmit={saveAvailability} key={data.week+":"+available}>
        <label>Minha disponibilidade nesta semana (horas)<input type="number" name="minutes" min="0" max={168} step=".01"
          defaultValue={available!=null ? available/60 : ""} required/></label>
        <button className="crm-secondary" disabled={busy}>Salvar disponibilidade</button>
        {data.admin && <button className="crm-secondary" type="button" onClick={changePolicy}><Settings2 size={16}/>Limites</button>}
      </form>}
      {error && <p className="crm-error" role="alert">{error}</p>}
    </AccentSurface>
    <AccentSurface tone="quiet" className="delivery-panel p13-section">
      <header><div><h2><CalendarDays size={21}/>Carga por responsável</h2><p>Selecione um responsável ou projeto para identificar a origem das horas.</p></div></header>
      <div className="p13-capacity-list">{data.capacity.map(row=>{
        const ratio=row.available ? 100*row.committed/row.available : null;
        const excess=row.available!==null ? Math.max(0,row.committed-row.available) : 0;
        const label=row.available===null ? project ? "Disponibilidade compartilhada" : "Disponibilidade a definir" :
          row.available===0 ? "Sem capacidade disponível" : ratio!==null && ratio>data.policy.overload ? "Sobrecarga" :
            ratio!==null && ratio>=data.policy.warning ? "Atenção" : "Dentro do limite";
        const state=excess>0 || ratio!==null && ratio>data.policy.overload ? "alert" : ratio!==null && ratio>=data.policy.warning ? "attention" : ratio===null ? "neutral" : "ok";
        return <section className="p13-capacity-person" key={row.id}>
          <header><h3>{row.name}</h3><span className="p13-badge" data-state={state}>{ratio!==null && percent(ratio)+" · "}{label}</span></header>
          <CapacityValues row={row} project={project}/>
          {ratio!==null && <progress max={Math.max(100,data.policy.overload)} value={Math.min(ratio,Math.max(100,data.policy.overload))}
            aria-label={`Ocupação de ${row.name}: ${percent(ratio)}`}/>}
          {(excess>0 || row.unestimated>0 || row.uncommitted>0) && <p className="p13-muted">
            {[excess>0 && minutesLabel(excess)+" acima da capacidade",row.unestimated>0 && row.unestimated+" sem estimativa",
              row.uncommitted>0 && row.uncommitted+" sem reserva"].filter(Boolean).join(" · ")}</p>}
          {row.bookedTasks.length>0 && <details><summary>Ver tarefas comprometidas</summary><ul className="p13-rows">
            {row.bookedTasks.map((task,index)=><li key={task.id+index}><a className="p13-link" href={"/execucao?tarefa="+encodeURIComponent(task.id)}>{task.title}</a>
              <strong>{minutesLabel(task.minutes)}</strong></li>)}</ul></details>}
        </section>;
      })}</div>
    </AccentSurface>
    <AccentSurface tone="quiet" className="delivery-panel p13-section">
      <header><h2><Clock3 size={21}/>Apontamentos no período</h2></header>
      {data.efforts.length ? <ul className="p13-rows">{data.efforts.map(item=><li key={item.id}>
        <div><strong>{item.data.activity}</strong><p><a className="p13-link" href={"/execucao?tarefa="+encodeURIComponent(item.task)}>{item.title}</a> · {dateLabel(item.period)}
          {item.data.rework && " · Retrabalho"}</p>{item.data.notes && <p>{item.data.notes}</p>}</div>
        <strong>{minutesLabel(item.data.minutes)}</strong>
        {!item.data.legacy && (item.member===data.me || data.admin) && <button className="crm-secondary" type="button" disabled={busy} onClick={()=>editEffort(item)}>Revisar</button>}
      </li>)}</ul> : <p className="p13-empty-state">Nenhum esforço registrado neste período.</p>}
    </AccentSurface>
  </div>;
}

const descriptions=[
  ["Receita recorrente contratada","monthly"],["Pontual contratado no mês","oneTime"],["Receita estimada","estimate"],
  ["Receita realizada","revenue"],["Custos e despesas variáveis","variable"],["Fixos diretos","fixed"],
  ["Fixos compartilhados","allocated"],["Margem de contribuição","contribution"],["Resultado operacional","operating"],["Recebimentos registrados","received"],
] as const;
function maybeSum(rows:FinanceRow[],key:"revenue"|"estimate"|"received"|"contribution"|"operating"){
  const known=rows.filter(row=>row[key]!==null);
  return known.length ? known.reduce((sum,row)=>sum+row[key]!,0) : null;
}
function FinanceDetails({row,threshold}:{row:FinanceRow;threshold:number}){
  return <details className="p13-finance-detail"><summary>
    <span><Folder size={18}/><strong>{row.name}</strong></span>
    <span>{money(row.revenue)}<small>Realizada</small></span>
    <span>{money(row.operating)}<small>Resultado operacional</small></span>
    <span className="p13-badge" data-state={row.partial.length ? "attention" : row.margin!==null && row.margin<threshold ? "alert" : "ok"}>
      {row.partial.length ? "Parcial" : percent(row.margin)}</span>
  </summary>
    <dl className="p13-values">{descriptions.map(([label,key])=><div key={key}><dt>{label}</dt><dd>{money(row[key])}
      {key==="contribution" && row.margin!==null && <small> · {percent(row.margin)}</small>}</dd></div>)}
      <div><dt>Estimativa de esforço</dt><dd>{minutesLabel(row.plannedMinutes)}</dd></div>
      <div><dt>Esforço realizado</dt><dd>{minutesLabel(row.actual)}</dd></div>
      <div><dt>Retrabalho</dt><dd>{minutesLabel(row.rework)}</dd></div>
      <div><dt>Entregas atrasadas</dt><dd>{row.overdue}</dd></div>
    </dl>
    {row.allocationBasis && <p className="p13-muted">Rateio por {row.allocationBasis.toLowerCase()} · base {row.allocationBasis==="Horas realizadas" ?
      minutesLabel(row.allocationBase) : row.allocationBase+" participação"}.</p>}
    {row.partial.length>0 && <ul className="p13-limitations">{row.partial.map(issue=><li key={issue}>{issue}</li>)}</ul>}
    {row.lines.length>0 && <div><h3>Composição dos custos</h3><ul className="p13-rows">{row.lines.map(item=><li key={item.id}>
      <div><strong>{item.href ? <a className="p13-link" href={item.href}>{item.label}</a> : item.label}</strong><p>{item.kind}</p></div><strong>{money(item.amount)}</strong>
    </li>)}</ul></div>}
    {row.company && <a className="p13-link" href={"/carteira?"+new URLSearchParams({vista:"contas",conta:row.company})}>Abrir cliente <ArrowRight size={15}/></a>}
  </details>;
}

export function FinanceView({data,company,project,setRevision,revision,openBudget,openPool,write,busy,error}:{
  data:P13Data;company:string;project:string;revision:string;setRevision:(value:string)=>void;openBudget:()=>void;openPool:()=>void;
  write:Write;busy:boolean;error:string;
}) {
  const key=useWriteKey();
  const doc=data.closing;
  const rows=(project ? (doc?.projects||[]).filter(row=>row.project===project) : (doc?.rows||[]).filter(row=>!company||row.company===company));
  const projectRows=company && !project ? (doc?.projects||[]).filter(row=>row.company===company && row.project) : [];
  const received=maybeSum(rows,"received");
  const summaries=[
    {label:"Receita realizada",value:maybeSum(rows,"revenue"),Icon:Wallet},
    {label:"Margem de contribuição",value:maybeSum(rows,"contribution"),Icon:ArrowDownRight},
    {label:"Resultado operacional",value:maybeSum(rows,"operating"),Icon:Coins},
    {label:"Recebimentos",value:received,Icon:CircleCheck},
  ];
  const close=()=>write(key({action:"close",month:data.month},data.closingRevision));
  return <div className="p13-stack">
    <div className="p13-metrics">{summaries.map(({label,value,Icon})=><div className="p13-metric" data-eba-surface="soft-light" key={label}>
      <span className="p13-icon"><Icon size={22}/></span><span><strong>{money(value)}</strong><small>{label}</small></span>
    </div>)}</div>
    <AccentSurface tone="quiet" className="delivery-panel p13-section">
      <header><div><h2><Layers3 size={21}/>Rentabilidade mensal</h2><p>{data.closingRevision ? "Revisão "+data.closingRevision+" · "+dateLabel(doc?.generated.slice(0,10)||data.today) :
        "Apuração preliminar com os dados do período."}</p></div>
        {data.admin && !revision && <div className="p13-actions">
          <button type="button" className="crm-secondary" onClick={openPool} disabled={busy}>Configurar rateio</button>
          <button type="button" className="crm-secondary" onClick={openBudget} disabled={busy || !rows.length && !project}>Lançar valores</button>
          <button type="button" className="crm-primary" disabled={busy} onClick={()=>void close()}>Salvar revisão</button>
        </div>}</header>
      {data.closingHistory.length>0 && <label className="p13-revision">Histórico<select value={revision} onChange={e=>setRevision(e.target.value)}>
        <option value="">Revisão atual</option>{data.closingHistory.map(row=><option key={row.revision} value={row.revision}>v{row.revision} · {dateLabel(row.created.slice(0,10))}</option>)}</select></label>}
      {error && <p className="crm-error" role="alert">{error}</p>}
      {data.admin && !revision && <p className="p13-muted">Salvar uma revisão concilia custos, horas e rateio com os dados atuais do período.</p>}
      {data.admin && !!doc?.unallocated && <p className="p13-attention">{money(doc.unallocated)} sem rateio por falta de uma base válida.</p>}
      {rows.length ? <div className="p13-finance-list">{rows.map(row=><FinanceDetails key={row.project||row.company} row={row} threshold={data.policy.margin}/>)}</div> :
        <p className="p13-empty-state">Nenhum cliente ou projeto com dados neste recorte.</p>}
    </AccentSurface>
    {projectRows.length>0 && <AccentSurface tone="quiet" className="delivery-panel p13-section">
      <header><h2><Folder size={20}/>Detalhe por projeto</h2></header>
      {projectRows.map(row=><FinanceDetails key={row.project} row={row} threshold={data.policy.margin}/>)}
    </AccentSurface>}
  </div>;
}
