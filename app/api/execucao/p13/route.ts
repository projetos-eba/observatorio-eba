import { z } from "zod";
import { readJsonRequest,RequestBodyError } from "../../../../lib/http-body";
import { monday } from "../../../carteira/model";
import { validDate } from "../../../carteira/csv";
import { reply,fail,sameOrigin } from "../../../conteudo/server";
import { accountScope,getCrmMember,type WorkspaceSession } from "../../../crm/session";
import { offsetDay,today } from "../../../crm/model";
import { activeClient } from "../../../lixeira/server";
import { projectAccess } from "../../../projetos/access";
import { taskKinds } from "../../../execucao/model";
import { appendRecord,ExecutionError,latestRecord,latestRecords,revisions,writeReceipt } from "../../../execucao/p13-records";
import { bookingId,capacity,workRecords } from "../../../execucao/p13-capacity";
import { budgetId,calculateClosing,monthEnd } from "../../../execucao/p13-finance";
import { hasPendingSeries,insertTaskStatements,scopedSeries,syncSeries } from "../../../execucao/p13-series";
import { projectForExecution,taskById,visibleTasks,type TaskRow,type TaskSQL } from "../../../execucao/p13-tasks";
import { allocationMethods,costKinds,defaultPolicy,frequencies,type Budget,type Closing,type Context,type Effort,type Policy,type Pool,
  type ProjectOption,type Series } from "../../../execucao/p13-model";

export const dynamic="force-dynamic";
const date=z.string().refine(validDate);
const week=date.refine(value=>monday(value)===value);
const month=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const id=z.string().trim().max(180);
const title=z.string().trim().min(1).max(240);
const money=z.number().int().min(0).max(9999999999);
const context=z.object({company:id,project:id}).strict();
const key={id:z.string().uuid(),revision:z.number().int().nonnegative().max(1000000),command:z.string().uuid()};
const checklist=z.array(z.string().trim().min(1).max(240)).max(20);
const estimate=z.number().int().min(0).max(100000).nullable();
const budget=z.object({
  revenue:money.nullable(),estimate:money.nullable(),received:money.nullable(),hourly:money.nullable(),complete:z.boolean(),
  costs:z.array(z.object({id:z.string().uuid(),kind:z.enum(costKinds),description:title,amount:money}).strict()).max(80)
    .refine(rows=>new Set(rows.map(item=>item.id)).size===rows.length),
}).strict();
const write=z.discriminatedUnion("action",[
  z.object({action:z.literal("sync")}).strict(),
  z.object({...key,action:z.literal("task"),context,title,owner:id,due:z.union([date,z.literal("")]),estimate,
    kind:z.enum(taskKinds),checklist}).strict(),
  z.object({...key,action:z.literal("series"),context,title,owner:id,start:date,frequency:z.enum(frequencies),active:z.boolean(),estimate,checklist}).strict(),
  z.object({...key,action:z.literal("effort"),task:id,activity:title,day:date,minutes:z.number().int().min(1).max(1440),
    notes:z.string().trim().max(1500),rework:z.boolean(),voided:z.boolean(),legacy:z.enum(["preservar","substituir",""]).optional()}).strict(),
  z.object({...key,action:z.literal("booking"),task:id,week,minutes:z.number().int().min(0).max(10080)}).strict(),
  z.object({...key,action:z.literal("budget"),context,month,value:budget}).strict(),
  z.object({...key,action:z.literal("pool"),month,value:z.object({amount:money,method:z.enum(allocationMethods),companies:z.array(id).max(180)}).strict()}).strict(),
  z.object({...key,action:z.literal("close"),month}).strict(),
  z.object({...key,action:z.literal("policy"),warning:z.number().int().min(1).max(500),
    overload:z.number().int().min(1).max(500),margin:z.number().min(-100).max(100)}).strict(),
]);
type Input=z.infer<typeof write>;
const empty:Context={company:"",project:""};
function failure(error:unknown){
  if(error instanceof ExecutionError || error instanceof RequestBodyError)return fail(error.message,error.status);
  if(error instanceof z.ZodError)return fail("Confira os campos preenchidos.");
  return fail("Não foi possível concluir a operação de Execução.",503);
}
function requireAdmin(session:WorkspaceSession){
  if(!session.admin)throw new ExecutionError("Configuração reservada a administradores.",403);
}

async function confirmContext(session:WorkspaceSession,ref:Context,owner?:string):Promise<Context>{
  if(owner && !(await session.db.prepare("SELECT 1 FROM crm_members WHERE id=?").bind(owner).first()))
    throw new ExecutionError("Selecione um responsável válido.");
  if(ref.project){
    const project=await projectForExecution(session,ref.project,owner);
    if(!project || ref.company && ref.company!==project.company)throw new ExecutionError("Projeto indisponível para este cliente ou responsável.",404);
    return {company:project.company||"",project:project.id};
  }
  if(ref.company){
    const scope=accountScope(session,"a.company");
    if(!(await session.db.prepare(`SELECT 1 FROM crm_accounts a WHERE a.company=? AND ${scope.sql} AND ${activeClient("a.company")}`)
      .bind(ref.company,...scope.args).first()))throw new ExecutionError("Cliente indisponível.",404);
  }else if(owner && owner!==session.id)throw new ExecutionError("Vincule um cliente ou projeto para atribuir a outra pessoa.");
  return ref;
}
function contextGuard(session:WorkspaceSession,ref:Context,owner?:string):TaskSQL {
  if(ref.project){
    const scope=projectAccess(session,"p","active");
    const ownerFilter=owner ? "AND (p.owner=? OR EXISTS(SELECT 1 FROM project_members pm WHERE pm.project=p.id AND pm.member=?))" : "";
    return {sql:`EXISTS(SELECT 1 FROM projects p WHERE p.id=? AND coalesce(p.company,'')=? AND ${scope.sql} ${ownerFilter})`,
      args:[ref.project,ref.company,...scope.args,...(owner ? [owner,owner] : [])]};
  }
  if(ref.company){
    const scope=accountScope(session,"a.company");
    return {sql:`EXISTS(SELECT 1 FROM crm_accounts a WHERE a.company=? AND ${scope.sql} AND ${activeClient("a.company")})`,args:[ref.company,...scope.args]};
  }
  return {sql:"1=1",args:[]};
}

async function taskRows(session:WorkspaceSession){
  const scope=visibleTasks(session);
  return (await session.db.prepare(scope.sql).bind(...scope.args).all<TaskRow>()).results;
}

async function portfolio(session:WorkspaceSession){
  const project=projectAccess(session,"p","active");
  const db=session.db;
  const [projects,names]=await db.batch<Record<string,unknown>>([
    db.prepare(`SELECT p.id,p.id project,p.title name,coalesce(p.company,'') company,
      (SELECT json_group_array(pm.member) FROM project_members pm WHERE pm.project=p.id) members,p.owner
      FROM projects p WHERE ${project.sql} ORDER BY p.title`).bind(...project.args),
    db.prepare("SELECT id,name FROM crm_members ORDER BY name"),
  ]);
  return {projects:projects.results.map(row=>({...row,members:[String(row.owner),...JSON.parse(String(row.members||"[]"))]})) as ProjectOption[],
    names:new Map(names.results.map(row=>[String(row.id),String(row.name)]))};
}

async function inputsForClosing(session:WorkspaceSession,period:string) {
  const tasks=await taskRows(session);
  const {efforts}=await workRecords(session,tasks,offsetDay(monthEnd(period),-1));
  const [budgets,pool]=await Promise.all([
    latestRecords<Budget>(session.db,"budget","period=?",[period]),
    latestRecord<Pool>(session.db,"pool",period),
  ]);
  return {tasks,efforts,budgets,pool:pool||undefined};
}

function scopedClosing(doc:Closing,accounts:Set<string>,projects:Set<string>,admin:boolean):Closing{
  if(admin)return doc;
  const trim=(row:Closing["rows"][number])=>{
    const {budget:_budget,...safe}=row;void _budget;
    const lines=safe.lines.filter(item=>row.project || item.id.startsWith(":") || item.id==="pool");
    return {...safe,lines};
  };
  return {generated:doc.generated,month:doc.month,unallocated:0,rows:doc.rows.filter(row=>accounts.has(row.company)).map(trim),
    projects:doc.projects.filter(row=>row.project && projects.has(row.project) && accounts.has(row.company)).map(trim)};
}

export async function GET(request:Request) {
  try{
    const session=await getCrmMember();
    if(!session)return fail("Entre para abrir Execução.",401);
    const params=new URL(request.url).searchParams;
    const start=week.parse(params.get("semana")||monday(today()));
    const weeks=z.coerce.number().int().min(1).max(12).parse(params.get("semanas")||1);
    const period=month.parse(params.get("mes")||today().slice(0,7));
    const company=id.parse(params.get("cliente")||"");
    const project=id.parse(params.get("projeto")||"");
    const owner=id.parse(params.get("responsavel")||"");
    const past=z.coerce.number().int().positive().optional().parse(params.get("revisao")||undefined);
    if(company || project)await confirmContext(session,{company,project});
    const archiveView=params.get("financeiro")==="1";
    const [{projects,names},allTasks,series,policy,accountRows]=await Promise.all([
      portfolio(session),taskRows(session),scopedSeries(session),latestRecord<Policy>(session.db,"policy","workspace"),
      (async()=>{
        const scope=accountScope(session,"a.company");
        return session.db.prepare(`SELECT a.company FROM crm_accounts a WHERE ${scope.sql} AND ${activeClient("a.company")}`)
          .bind(...scope.args).all<{company:string}>();
      })(),
    ]);
    const through=offsetDay(start,7*weeks-1);
    const finalDay=archiveView && monthEnd(period)>through ? monthEnd(period) : through;
    const {efforts,bookings,logged}=await workRecords(session,allTasks,finalDay);
    const tasks=company ? allTasks.filter(row=>row.company===company) : allTasks;
    const [load,pendingSync]=await Promise.all([
      capacity(session,tasks,efforts,bookings,names,start,weeks,owner,project),
      hasPendingSeries(session,series),
    ]);
    const accounts=new Set(accountRows.results.map(row=>row.company));
    const allowed=new Set(projects.map(row=>row.id));
    const [budgets,pool,closing,closingHistory]=archiveView ? await Promise.all([
      session.admin ? latestRecords<Budget>(session.db,"budget","period=?",[period]) : Promise.resolve([]),
      session.admin ? latestRecord<Pool>(session.db,"pool",period) : Promise.resolve(null),
      latestRecord<Closing>(session.db,"closing",period,past),
      revisions(session.db,"closing",period),
    ]) : [[],null,null,[]] as const;
    if(past && !closing)throw new ExecutionError("Revisão indisponível.",404);
    const preview=archiveView && !closing ? await calculateClosing(session,period,allTasks,efforts,budgets,pool||undefined) : undefined;
    const choices=tasks.filter(row=>!project || row.project===project);
    const choiceIds=new Set(choices.map(row=>row.id));
    return reply({today:today(),week:start,weeks,month:period,admin:session.admin,me:session.id,projects,
      taskChoices:choices.map(({id,title,owner,actual,project,company,estimate,status})=>({id,title,owner,actual,project,company,estimate,status,logged:logged.has(id)})),
      bookings:bookings.filter(row=>row.period===start && choiceIds.has(row.task)),

      series:series.filter(row=>(!company || company===row.company) && (!project || project===row.project)),
      policy:policy?.data || defaultPolicy,policyRevision:policy?.revision||0,pendingSync,
      capacity:load.rows,totals:load.totals,efforts:load.efforts,
      pool:pool||undefined,closing:closing ? scopedClosing(closing.data,accounts,allowed,session.admin) : preview,
      closingRevision:closing?.revision||0,closingHistory,budgets,
    });
  }catch(error){return failure(error);}
}

export async function POST(request:Request){
  if(!sameOrigin(request))return fail("Origem inválida.",403);
  try {
    const session=await getCrmMember();
    if(!session)return fail("Entre para alterar Execução.",401);
    const input=write.parse(await readJsonRequest(request,64000));
    if(input.action==="sync")return reply(await syncSeries(session));
    if(["budget","pool","close","policy"].includes(input.action))requireAdmin(session);
    const receipt=await writeReceipt(session,input,input);
    if(receipt.prior)return reply(receipt.prior);
    return reply(await save(session,input,receipt));
  }catch(error){return failure(error);}
}

async function save(session:WorkspaceSession,input:Exclude<Input,{action:"sync"}>,receipt:Awaited<ReturnType<typeof writeReceipt>>){
  const {db}=session;
  if(input.action==="task" || input.action==="series"){
    const owner=input.owner || session.id;
    const ref=await confirmContext(session,input.context,owner);
    const guard=contextGuard(session,ref,owner);
    if(input.action==="task"){
      if(input.revision)throw new ExecutionError("Crie a tarefa com uma nova referência.");
      const also=insertTaskStatements(db,{...input,context:ref,creator:session.id,owner,
        guard:"EXISTS(SELECT 1 FROM execution_records WHERE command=? AND fingerprint=?)",args:[input.command,receipt.hash]});
      return appendRecord(session,"taskCreate",input,{...ref,task:input.id,member:owner,period:input.due,data:{}},receipt,guard,also);
    }
    const prior=await latestRecord<Series>(db,"series",input.id);
    if(prior && (prior.company!==ref.company || prior.project!==ref.project ||
      !(await scopedSeries(session)).some(item=>item.id===prior.id)))throw new ExecutionError("Recorrência indisponível.",404);
    const effective=prior?.data.effective || input.start;
    const updatedStart=prior && (prior.data.start!==input.start || prior.data.frequency!==input.frequency);
    const resume=prior && !prior.data.active && input.active;
    const value:Series={title:input.title,owner,start:input.start,frequency:input.frequency,active:input.active,estimate:input.estimate,checklist:input.checklist,
      effective:updatedStart || resume ? (input.start>today() ? input.start : resume ? offsetDay(today(),1) : today()) : effective};
    return appendRecord(session,"series",input,{...ref,task:"",member:owner,period:input.start,data:value},receipt,guard);
  }
  if(input.action==="booking" || input.action==="effort"){
    const task=await taskById(session,input.task);
    if(!task)throw new ExecutionError("Tarefa indisponível.",404);
    const ref={company:task.company,project:task.project};
    const visible=visibleTasks(session);
    const guard={sql:`EXISTS(SELECT 1 FROM (${visible.sql}) t WHERE t.id=? AND t.revision=?)`,args:[...visible.args,task.id,task.revision]};
    if(input.action==="booking"){
      if(!session.admin && task.owner!==session.id)throw new ExecutionError("Somente o responsável ou um administrador pode reservar essas horas.",403);
      const id=bookingId(task.id,input.week);
      return appendRecord(session,"booking",{...input,id},{...ref,task:task.id,member:task.owner,period:input.week,data:{minutes:input.minutes}},receipt,guard);
    }
    if(input.day>today())throw new ExecutionError("Informe uma data de esforço até hoje.");
    const past=await latestRecord<Effort>(db,"effort",input.id);
    if(past && (past.task!==input.task || past.member!==session.id && !session.admin))
      throw new ExecutionError("Apontamento indisponível.",404);
    if(!past && input.voided)throw new ExecutionError("O apontamento ainda não existe.",404);
    if(!past && !session.admin && task.owner!==session.id && !ref.project)
      throw new ExecutionError("Aponte horas em uma tarefa atribuída a você ou em um projeto que você acompanha.",403);
    const prior=await db.prepare("SELECT 1 FROM execution_records WHERE kind='effort' AND task=? LIMIT 1").bind(task.id).first();
    const bridge=!prior && task.actual!==null;
    if(bridge && !input.legacy)throw new ExecutionError("Confirme como tratar as horas já registradas na tarefa.");
    const value={...past?.data,activity:input.activity,day:input.day,minutes:input.minutes,notes:input.notes,rework:input.rework,voided:input.voided,
      ...(bridge ? {legacyDay:input.legacy==="preservar" ? task.completed || today() : "",
        legacyMinutes:input.legacy==="preservar" ? task.actual : undefined,legacyMember:task.owner} : {})};
    if(bridge){guard.sql+=" AND NOT EXISTS(SELECT 1 FROM execution_records WHERE kind='effort' AND task=?)";guard.args.push(task.id);}
    return appendRecord(session,"effort",input,{...ref,task:task.id,member:past?.member||session.id,period:input.day,data:value},receipt,guard);
  }
  if(input.action==="budget"){
    const ref=await confirmContext(session,input.context);
    if(!ref.company)throw new ExecutionError("Informe o cliente de referência.");
    return appendRecord(session,"budget",{...input,id:budgetId(ref,input.month)},{...ref,task:"",member:"",period:input.month,data:input.value},
      receipt,contextGuard(session,ref));
  }
  if(input.action==="pool"){
    const companies=[...new Set(input.value.companies)];
    for(const company of companies)await confirmContext(session,{company,project:""});
    return appendRecord(session,"pool",{...input,id:input.month},{...empty,task:"",member:"",period:input.month,data:{...input.value,companies}},receipt);
  }
  if(input.action==="policy"){
    if(input.warning>input.overload)throw new ExecutionError("O limite de atenção deve ser menor ou igual ao de sobrecarga.");
    return appendRecord(session,"policy",{...input,id:"workspace"},{...empty,task:"",member:"",period:"",data:{
      warning:input.warning,overload:input.overload,margin:input.margin,
    }},receipt);
  }
  const read=await inputsForClosing(session,input.month);
  const value=await calculateClosing(session,input.month,read.tasks,read.efforts,read.budgets,read.pool);
  return appendRecord(session,"closing",{...input,id:input.month},{...empty,task:"",member:"",period:input.month,data:value},receipt);
}
