"use client";

import { useRef,useState,type FormEvent,type ReactNode } from "react";
import { CalendarClock,Check,Clock3,Plus,Repeat2,Trash2 } from "lucide-react";
import { TemplateApply } from "../configuracoes/template-apply";
import { ProjectDialog } from "../projetos/context-panel";
import { dateLabel } from "../crm/model";
import { taskKinds,type Option } from "./model";
import { allocationMethods,costKinds,frequencies,minutesLabel,type Budget,type Context,type Cost,type EffortRow,type P13Data,type RecordEntry,type Series } from "./p13-model";

export type Write=(body:Record<string,unknown>)=>Promise<boolean>;
export const formText=(form:FormData,key:string)=>String(form.get(key) || "").trim();
export const minutesFrom=(value:string)=>value==="" ? null : Math.round(Number(value)*60);
export const centsFrom=(value:string)=>value==="" ? null : Math.round(Number(value)*100);
const entered=(value:number|null|undefined,scale=1)=>value==null ? "" : value/scale;

export function useWriteKey(id?:string) {
  const current=useRef<{id:string;command:string;signature:string}|null>(null);
  return (body:Record<string,unknown>,revision=0)=>{
    const signature=JSON.stringify({body,revision});
    if(!current.current || current.current.signature!==signature){
      current.current={id:id || current.current?.id || crypto.randomUUID(),command:crypto.randomUUID(),signature};
    }
    return {...body,id:current.current.id,command:current.current.command,revision};
  };
}

export function P13Error({text}:{text:string}) {
  return text ? <p className="crm-error" role="alert">{text}</p> : null;
}

type DialogProps={busy:boolean;error:string;close:()=>void;write:Write};
type ContextProps={data:P13Data;accounts:Option[];members:Option[];context:Context};

export function ContextControls({data,accounts,members,context,initialOwner,locked=false,owner=true}:ContextProps & {
  initialOwner?:string;locked?:boolean;owner?:boolean;
}) {
  const [company,setCompany]=useState(context.company);
  const [project,setProject]=useState(context.project);
  const [assigned,setAssigned]=useState(initialOwner||data.me);
  const linked=data.projects.find(row=>row.id===project);
  const assignable=linked ? members.filter(row=>linked.members.includes(row.id)) : company ? members : members.filter(row=>row.id===data.me);
  const current=assignable.some(row=>row.id===assigned) ? assigned : assignable[0]?.id || "";
  return <>
    <div className="p13-fields">
      <label>Cliente<select name={locked ? undefined : "company"} disabled={locked || !!linked} value={linked?.company ?? company}
        onChange={e=>{setCompany(e.target.value);setProject("");}}>
        <option value="">Sem cliente</option>{accounts.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label>Projeto<select name={locked ? undefined : "project"} disabled={locked} value={project} onChange={e=>setProject(e.target.value)}>
        <option value="">Sem projeto</option>{data.projects.filter(row=>!company || row.company===company || row.id===project).map(row=>
          <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    </div>
    {(locked || linked) && <input type="hidden" name="company" value={linked?.company ?? company}/>}
    {locked && <input type="hidden" name="project" value={project}/>}
    {owner && <label>Responsável<select name="owner" value={current} onChange={e=>setAssigned(e.target.value)}>
      {assignable.map(row=><option key={row.id} value={row.id}>{row.id===data.me ? "Você" : row.name}</option>)}</select></label>}
  </>;
}

function Actions({busy,close,label,children}:{busy:boolean;close:()=>void;label:string;children?:ReactNode}) {
  return <div className="p13-actions">
    {children}<button type="button" className="crm-secondary" disabled={busy} onClick={close}>Cancelar</button>
    <button className="crm-primary" disabled={busy}><Check size={18} aria-hidden="true"/>{busy ? "Salvando…" : label}</button>
  </div>;
}

export function TaskDialog({busy,error,close,write,data,accounts,members,context}:DialogProps & ContextProps){
  const key=useWriteKey();
  const [checklist,setChecklist]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    if(await write(key({action:"task",context:{company:formText(form,"company"),project:formText(form,"project")},
      title:formText(form,"title"),owner:formText(form,"owner"),kind:formText(form,"kind")||"Solicitação",
      due:formText(form,"due"),estimate:minutesFrom(formText(form,"estimate")),
      checklist:formText(form,"checklist").split("\n").map(v=>v.trim()).filter(Boolean),
    }))) close();
  }
  return <ProjectDialog title="Nova tarefa" close={close} drawer busy={busy}>
    <form className="p13-form" onSubmit={submit}>
      <label>Título<input name="title" required maxLength={240} placeholder="O que precisa ser feito?"/></label>
      <details open={context.company || context.project ? true : undefined}><summary>Contexto e detalhes</summary>
        <div className="p13-form">
          <ContextControls {...{data,accounts,members,context}} />
          <div className="p13-fields"><label>Prazo<input type="date" name="due"/></label>
            <label>Estimativa (horas)<input type="number" name="estimate" min={0} max={1666} step=".01"/></label></div>
          <label>Tipo<select name="kind" defaultValue="Solicitação">{taskKinds.map(kind=><option key={kind}>{kind}</option>)}</select></label>
          <TemplateApply kind="checklist" disabled={!!checklist.trim()} apply={model=>setChecklist(model.items.join("\n"))}/>
          <label>Checklist<textarea name="checklist" rows={3} value={checklist} onChange={event=>setChecklist(event.target.value)}
            placeholder="Uma etapa por linha" maxLength={4820}/></label>
        </div>
      </details>
      <P13Error text={error}/><Actions {...{busy,close}} label="Criar tarefa"/>
    </form>
  </ProjectDialog>;
}

export function SeriesDialog({item,busy,error,close,write,data,accounts,members,context}:DialogProps & ContextProps & {item?:RecordEntry<Series>}) {
  const base=item?.data;
  const key=useWriteKey(item?.id);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const form=new FormData(event.currentTarget);
    if(await write(key({action:"series",context:{company:formText(form,"company"),project:formText(form,"project")},
      title:formText(form,"title"),owner:formText(form,"owner"),start:formText(form,"start"),frequency:formText(form,"frequency"),
      estimate:minutesFrom(formText(form,"estimate")),active:form.get("active")==="on",
      checklist:formText(form,"checklist").split("\n").map(v=>v.trim()).filter(Boolean)
    },item?.revision)))close();
  }
  return <ProjectDialog title={item ? "Editar recorrência" : "Nova recorrência"} close={close} drawer busy={busy}>
    <form className="p13-form" onSubmit={submit}>
      <label>Título da tarefa<input name="title" defaultValue={base?.title} maxLength={240} required/></label>
      <ContextControls data={data} accounts={accounts} members={members} context={item||context} initialOwner={base?.owner} locked={!!item}/>
      <div className="p13-fields"><label>Primeira ocorrência<input type="date" name="start" defaultValue={base?.start||data.today} required/></label>
        <label>Frequência<select name="frequency" defaultValue={base?.frequency||"Semanal"}>{frequencies.map(name=><option key={name}>{name}</option>)}</select></label></div>
      <label>Estimativa por ocorrência (horas)<input type="number" name="estimate" min={0} max={1666} step=".01" defaultValue={entered(base?.estimate,60)}/></label>
      <label>Checklist<textarea rows={4} name="checklist" defaultValue={base?.checklist.join("\n")} placeholder="Uma etapa por linha" maxLength={2400}/></label>
      <label className="p13-check"><input name="active" type="checkbox" defaultChecked={base?.active??true}/>Gerar tarefas desta série</label>
      <p className="p13-muted"><Repeat2 size={15} aria-hidden="true"/>Ao retomar uma série, a geração segue as datas futuras do calendário.</p>
      <P13Error text={error}/><Actions {...{busy,close}} label="Salvar recorrência"/>
    </form>
  </ProjectDialog>;
}

export function EffortDialog({data,initialTask,item,busy,error,close,write}:DialogProps & {data:P13Data;initialTask?:string;item?:EffortRow}){
  const [task,setTask]=useState(item?.task||initialTask||"");
  const itemTask=data.taskChoices.find(row=>row.id===task);
  const key=useWriteKey(item?.id);
  const memo=item?.data;
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const form=new FormData(event.currentTarget);
    const voided=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="cancel";
    if(await write(key({action:"effort",task,activity:formText(form,"activity"),day:formText(form,"day"),
      minutes:minutesFrom(formText(form,"minutes")),notes:formText(form,"notes"),rework:form.get("rework")==="on",
      legacy:formText(form,"legacy"),voided
    },item?.revision)))close();
  }
  return <ProjectDialog title={item ? "Revisar apontamento" : "Registrar esforço"} close={close} drawer busy={busy}>
    <form className="p13-form" onSubmit={submit}>
      <label>Tarefa<select value={task} onChange={e=>setTask(e.target.value)} required disabled={!!item}>
        <option value="">Selecione uma tarefa</option>{data.taskChoices.map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
      <label>Atividade<input name="activity" defaultValue={memo?.activity||itemTask?.title||""} placeholder="Ex. Revisão de criativos" required maxLength={240}/></label>
      <div className="p13-fields"><label>Data<input type="date" name="day" defaultValue={memo?.day||data.today} max={data.today} required/></label>
        <label>Duração (horas)<input type="number" name="minutes" min=".016" max={24} step="any" required defaultValue={entered(memo?.minutes,60)}/></label></div>
      <label>Observações<textarea rows={3} name="notes" defaultValue={memo?.notes} maxLength={1500}/></label>
      <label className="p13-check"><input type="checkbox" name="rework" defaultChecked={memo?.rework}/>Registrar como retrabalho</label>
      {!item && itemTask?.actual!=null && !itemTask.logged && <label>Horas já registradas · {minutesLabel(itemTask.actual)}
        <select name="legacy" required defaultValue=""><option value="">Selecione como reconciliar</option>
          <option value="preservar">Preservar como saldo anterior</option><option value="substituir">Substituir pelo apontamento detalhado</option></select>
      </label>}
      <P13Error text={error}/><Actions {...{busy,close}} label="Salvar apontamento">
        {item && <button className="crm-secondary" value="cancel" disabled={busy}>Invalidar apontamento</button>}
      </Actions>
    </form>
  </ProjectDialog>;
}

export function BookingDialog({data,initialTask,busy,error,close,write}:DialogProps & {data:P13Data;initialTask?:string}){
  const [task,setTask]=useState(initialTask||"");
  const choices=data.taskChoices.filter(row=>(data.admin||row.owner===data.me) && row.status!=="Concluída");
  const found=choices.find(row=>row.id===task);
  const booking=data.bookings.find(row=>row.task===task);
  const key=useWriteKey();
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const value=minutesFrom(formText(new FormData(event.currentTarget),"minutes"));
    if(await write(key({action:"booking",task,week:data.week,minutes:value},booking?.revision)))close();
  }
  return <ProjectDialog title="Reservar capacidade" close={close} drawer busy={busy}>
    <form className="p13-form" onSubmit={submit}>
      <p className="p13-help"><CalendarClock size={18} aria-hidden="true"/>Semana de {dateLabel(data.week)}. A reserva é atribuída ao responsável da tarefa.</p>
      <label>Tarefa<select value={task} required onChange={e=>setTask(e.target.value)}><option value="">Selecione uma tarefa</option>
        {choices.map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
      <label>Horas comprometidas<input key={task} type="number" name="minutes" min={0} max={168} step=".01" required
        defaultValue={entered(booking?.data.minutes ?? found?.estimate,60)}/></label>
      {!!booking && <p className="p13-muted">Use zero para liberar a reserva da semana.</p>}
      <P13Error text={error}/><Actions {...{busy,close}} label="Salvar reserva"/>
    </form>
  </ProjectDialog>;
}

export function PolicyDialog({data,busy,error,close,write}:DialogProps & {data:P13Data}){
  const key=useWriteKey();
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=new FormData(e.currentTarget);
    if(await write(key({action:"policy",warning:Number(formText(form,"warning")),overload:Number(formText(form,"overload")),margin:Number(formText(form,"margin"))},data.policyRevision)))close();
  }
  return <ProjectDialog title="Limites de acompanhamento" close={close} drawer busy={busy}>
    <form className="p13-form" onSubmit={submit}>
      <div className="p13-fields"><label>Atenção na capacidade (%)<input name="warning" type="number" min={1} max={500} required defaultValue={data.policy.warning}/></label>
        <label>Sobrecarga (%)<input name="overload" type="number" min={1} max={500} required defaultValue={data.policy.overload}/></label></div>
      <label>Margem de contribuição de referência (%)<input name="margin" type="number" min={-100} max={100} step=".1" required defaultValue={data.policy.margin}/></label>
      <P13Error text={error}/><Actions {...{busy,close}} label="Salvar limites"/>
    </form>
  </ProjectDialog>;
}

export function BudgetDialog({data,accounts,context,busy,error,close,write}:DialogProps & ContextProps){
  const [company,setCompany]=useState(context.company);
  const [project,setProject]=useState(context.project);
  const linked=data.projects.find(item=>item.id===project);
  const selected=linked?.company||company;
  const item=data.budgets.find(row=>row.company===selected && row.project===project);
  const doc=item?.data;
  const key=useWriteKey();
  const [costs,setCosts]=useState<Cost[]>(doc?.costs||[]);
  function changeContext(client:string,projectId:string){
    setCompany(client);setProject(projectId);
    const current=data.budgets.find(row=>row.company===client && row.project===projectId);
    setCosts(current?.data.costs||[]);
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const form=new FormData(event.currentTarget);
    const value:Budget={
      revenue:centsFrom(formText(form,"revenue")),estimate:centsFrom(formText(form,"estimate")),received:centsFrom(formText(form,"received")),
      hourly:centsFrom(formText(form,"hourly")),complete:form.get("complete")==="on",
      costs:costs.map(row=>({...row,description:formText(form,row.id+"-description"),kind:formText(form,row.id+"-kind") as Cost["kind"],
        amount:centsFrom(formText(form,row.id+"-amount")) ?? 0})),
    };
    if(await write(key({action:"budget",context:{company:selected,project},month:data.month,value},item?.revision)))close();
  }
  return <ProjectDialog title="Receitas e custos do período" close={close} drawer busy={busy}>
    <form className="p13-form" onSubmit={submit}>
      <div className="p13-fields">
        <label>Cliente<select value={selected} onChange={e=>changeContext(e.target.value,"")} required>
          <option value="">Selecione</option>{accounts.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>Projeto<select value={project} onChange={e=>changeContext(selected,e.target.value)}>
          <option value="">Sem projeto</option>{data.projects.filter(row=>row.company===selected).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      </div>
      <p className="p13-help">Use o cliente sem projeto para valores associados à conta inteira. Registre cada lançamento apenas uma vez.</p>
      <div className="p13-fields" key={selected+":"+project}>
        <label>Receita realizada (R$)<input name="revenue" type="number" min={0} step=".01" defaultValue={entered(doc?.revenue,100)}/></label>
        <label>Receita estimada (R$)<input name="estimate" type="number" min={0} step=".01" defaultValue={entered(doc?.estimate,100)}/></label>
        <label>Recebimentos registrados (R$)<input name="received" type="number" min={0} step=".01" defaultValue={entered(doc?.received,100)}/></label>
        <label>Custo da hora interna (R$)<input name="hourly" type="number" min={0} step=".01" defaultValue={entered(doc?.hourly,100)}/></label>
      </div>
      <fieldset className="p13-form" key={"costs:"+selected+":"+project}><legend>Custos do período</legend>
      {costs.map(row=><div className="p13-cost-edit" key={row.id}>
        <label>Descrição<input name={row.id+"-description"} defaultValue={row.description} required maxLength={240}/></label>
        <label>Categoria<select name={row.id+"-kind"} defaultValue={row.kind}>{costKinds.map(name=><option key={name}>{name}</option>)}</select></label>
        <label>Valor (R$)<input type="number" name={row.id+"-amount"} min={0} step=".01" required defaultValue={entered(row.amount,100)}/></label>
        <button type="button" className="crm-secondary" aria-label="Remover custo da revisão" onClick={()=>setCosts(items=>items.filter(item=>item.id!==row.id))}><Trash2 size={17}/></button>
      </div>)}
      <button type="button" className="crm-secondary" onClick={()=>setCosts(items=>[...items,{id:crypto.randomUUID(),kind:"Custo direto",description:"",amount:0}])}><Plus size={16}/>Adicionar custo</button>
      <label className="p13-check"><input name="complete" type="checkbox" defaultChecked={doc?.complete??false}/>Custos do período conferidos</label>
      </fieldset>
      <p className="p13-muted"><Clock3 size={15} aria-hidden="true"/>Se o custo interno for calculado pelas horas, retire o mesmo recurso dos fixos compartilhados.</p>
      <P13Error text={error}/><Actions {...{busy,close}} label="Salvar valores"/>
    </form>
  </ProjectDialog>;
}

export function PoolDialog({data,accounts,busy,error,close,write}:DialogProps & {data:P13Data;accounts:Option[]}){
  const key=useWriteKey(),item=data.pool;
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=new FormData(e.currentTarget);
    if(await write(key({action:"pool",month:data.month,value:{amount:centsFrom(formText(form,"amount")),method:formText(form,"method"),
      companies:form.getAll("company")}},item?.revision)))close();
  }
  return <ProjectDialog title="Rateio de custos fixos" close={close} drawer busy={busy}>
    <form className="p13-form" onSubmit={submit}>
      <label>Custos fixos compartilhados (R$)<input name="amount" type="number" min={0} step=".01" required defaultValue={entered(item?.data.amount,100)}/></label>
      <label>Critério<select name="method" defaultValue={item?.data.method||"Horas realizadas"}>{allocationMethods.map(value=><option key={value}>{value}</option>)}</select></label>
      <fieldset><legend>Clientes participantes</legend><p className="p13-muted">Sem seleção, todos os clientes ativos participam.</p>
        {accounts.map(row=><label className="p13-check" key={row.id}><input type="checkbox" name="company" value={row.id}
          defaultChecked={item?.data.companies.includes(row.id)}/>{row.name}</label>)}</fieldset>
      <P13Error text={error}/><Actions {...{busy,close}} label="Salvar rateio"/>
    </form>
  </ProjectDialog>;
}
