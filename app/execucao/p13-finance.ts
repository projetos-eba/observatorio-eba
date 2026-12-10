import { today } from "../crm/model";
import { accountScope,type WorkspaceSession } from "../crm/session";
import { activeClient } from "../lixeira/server";
import { projectAccess } from "../projetos/access";
import { allocate,type Budget,type Closing,type Context,type EffortRow,type FinanceLine,type FinanceRow,type Pool,type RecordEntry } from "./p13-model";
import type { TaskRow } from "./p13-tasks";

type Account = {id:string;name:string};
type Legacy = {company:string;revenue:number;costs:number;hourly:number};
type Contract = {company:string;monthly:number|null;oneTime:number|null};
type Amounts = {revenue:number|null;estimate:number|null;received:number|null};

export const budgetId=({company,project}:Context,month:string)=>JSON.stringify([company,project,month]);
export const monthEnd=(month:string)=>new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),1)).toISOString().slice(0,10);

async function sourceValues(session:WorkspaceSession,month:string){
  const scope=accountScope(session,"a.company"),start=month+"-01",end=monthEnd(month);
  const [accounts,legacy,contracts]=await session.db.batch<Record<string,unknown>>([
    session.db.prepare(`SELECT a.company id,c.name FROM crm_accounts a JOIN crm_companies c ON c.id=a.company
      WHERE ${scope.sql} AND ${activeClient("a.company")} ORDER BY c.name`).bind(...scope.args),
    session.db.prepare(`SELECT f.company,f.revenue,f.costs,f.hourly FROM delivery_finance f JOIN crm_accounts a ON a.company=f.company
      WHERE ${scope.sql} AND ${activeClient("a.company")} AND f.month=?`).bind(...scope.args,month),
    session.db.prepare(`WITH gains AS (
      SELECT d.company,d.monthly,d.once,h.deal,r.at,
        CASE WHEN json_type(r.commercialData,'$.monthly') IS NOT NULL THEN json_extract(r.commercialData,'$.monthly') ELSE d.monthly END bookedMonthly,
        CASE WHEN json_type(r.commercialData,'$.once') IS NOT NULL THEN json_extract(r.commercialData,'$.once') ELSE d.once END bookedOnce
      FROM crm_handoffs h JOIN crm_deals d ON d.id=h.deal JOIN crm_accounts a ON a.company=h.company
      JOIN crm_activities r ON r.deal=h.deal AND r.kind='Venda ganha' AND r.revision=(
        SELECT max(v.revision) FROM crm_activities v WHERE v.deal=h.deal AND v.kind='Venda ganha' AND v.at<?)
      WHERE ${scope.sql} AND ${activeClient("a.company")} AND a.since<? AND d.status='Ganho'
    ) SELECT company,sum(bookedMonthly) monthly,sum(CASE WHEN at>=? THEN bookedOnce END) oneTime FROM gains GROUP BY company`)
      .bind(end+"T03:00:00",...scope.args,end,start+"T03:00:00"),
  ]);
  return {accounts:accounts.results as Account[],legacy:new Map((legacy.results as Legacy[]).map(row=>[row.company,row])),
    contracts:new Map((contracts.results as Contract[]).map(row=>[row.company,row]))};
}

const measures = ["revenue","estimate","received"] as const;
const mergeAmounts=(rows:Amounts[]):Amounts=>Object.fromEntries(measures.map(key=>{
  const known=rows.filter(row=>row[key]!==null);
  return [key,known.length ? known.reduce((sum,row)=>sum+row[key]!,0) : null];
})) as Amounts;

function finish(row:FinanceRow) {
  row.costs=row.variable+row.fixed+row.allocated;
  row.contribution=row.revenue===null ? null : row.revenue-row.variable;
  row.operating=row.contribution===null ? null : row.contribution-row.fixed-row.allocated;
  row.margin=row.revenue && row.contribution!==null ? 100*row.contribution/row.revenue : null;
  row.operatingMargin=row.revenue && row.operating!==null ? 100*row.operating/row.revenue : null;
  return row;
}

function calculateUnit(account:Account,project:string,label:string,tasks:TaskRow[],efforts:EffortRow[],budget:RecordEntry<Budget>|undefined,
  legacy:Legacy|undefined,month:string,contextRate:number|null) {
  const doc=budget?.data;
  const real=doc?.revenue ?? legacy?.revenue ?? null;
  const rate=doc?.hourly ?? contextRate;
  const actual=efforts.reduce((sum,item)=>sum+item.data.minutes,0);
  const rework=efforts.filter(item=>item.data.rework).reduce((sum,item)=>sum+item.data.minutes,0);
  const labor=rate!==null ? Math.round(rate*actual/60) : null;
  const bad:string[]=[];
  const lines:FinanceLine[]=[];
  const add=(id:string,description:string,amount:number,kind:string,href?:string)=>lines.push({id,label:description,amount,kind,href});
  if (real===null) bad.push("Receita realizada ausente");
  if (!doc?.complete) bad.push(legacy ? "Custos do registro mensal anterior, sem detalhamento confirmado" : "Custos do período a conferir");
  if (actual && rate===null) bad.push("Custo-hora não informado");
  const end=monthEnd(month);
  const logged=new Set(efforts.map(item=>item.task));
  const missing=tasks.filter(task=>task.completed && task.completed>=month+"-01" && task.completed<end && !logged.has(task.id));
  if (missing.length) bad.push(missing.length+" tarefas concluídas sem apontamento no mês");
  const expense=doc?.costs||[];
  if (legacy) add("legacy-cost","Custos diretos do registro mensal anterior",legacy.costs,"Custo direto");
  for(const item of expense) add(item.id,item.description,item.amount,item.kind);
  if(labor!==null && actual) {
    add("labor","Mão de obra por apontamento",labor,"Mão de obra",
      "/execucao?"+new URLSearchParams({aba:"capacidade",cliente:account.id,...(project ? {projeto:project} : {})}));
  }
  const fixed=expense.filter(item=>item.kind==="Fixo direto").reduce((sum,row)=>sum+row.amount,0);
  const variable=expense.filter(item=>item.kind!=="Fixo direto").reduce((sum,row)=>sum+row.amount,0)+(legacy?.costs ?? 0)+(labor ?? 0);
  const plannedMinutes=tasks.filter(task=>task.due.startsWith(month)).reduce((sum,row)=>sum+(row.estimate??0),0);
  const overdue=tasks.filter(task=>task.due.startsWith(month) && ((task.completed && task.completed>task.due) ||
    (!task.completed && task.due<today()))).length;
  return finish({company:account.id,project,name:label,monthly:null,oneTime:null,
    revenue:real,estimate:doc?.estimate??null,received:doc?.received??null,costs:0,variable,fixed,allocated:0,labor,actual,plannedMinutes,rework,overdue,
    contribution:null,operating:null,margin:null,operatingMargin:null,partial:bad,lines,allocationBase:0,allocationBasis:"",budget});
}

export async function calculateClosing(session:WorkspaceSession,month:string,tasks:TaskRow[],efforts:EffortRow[],
  budgets:readonly RecordEntry<Budget>[],pool:RecordEntry<Pool>|undefined):Promise<Closing>{
  const {accounts,legacy,contracts}=await sourceValues(session,month);
  const projectScope=projectAccess(session,"p");
  const projects=(await session.db.prepare(`SELECT p.id,p.company,p.title FROM projects p WHERE p.company IS NOT NULL AND ${projectScope.sql}`)
    .bind(...projectScope.args).all<{id:string;company:string;title:string}>()).results;
  const rows:FinanceRow[]=[];
  const allProjects:FinanceRow[]=[];
  for(const account of accounts){
    const company=account.id;
    const accountTasks=tasks.filter(task=>task.company===company);
    const worked=efforts.filter(item=>item.company===company && item.period.startsWith(month));
    const inputs=budgets.filter(row=>row.company===company);
    const names=new Map(projects.filter(p=>p.company===company).map(p=>[p.id,p.title]));
    const activeProjects=new Set([...inputs.map(row=>row.project),...worked.map(row=>row.project),
      ...accountTasks.filter(row=>row.completed?.startsWith(month) || row.due.startsWith(month)).map(row=>row.project)].filter(id=>id && names.has(id)));
    const accountBudget=inputs.find(row=>!row.project);
    const baseline=accountBudget ? undefined : legacy.get(company);
    const rate=accountBudget?.data.hourly ?? legacy.get(company)?.hourly ?? null;

    function isUnit(record:Context,project:string){return project ? record.project===project : !activeProjects.has(record.project);}
    const units=[calculateUnit(account,"","Sem projeto",accountTasks.filter(t=>isUnit(t,"")),worked.filter(t=>isUnit(t,"")),accountBudget,baseline,month,rate),
      ...[...activeProjects].map(project=>calculateUnit(account,project,names.get(project)!,accountTasks.filter(t=>isUnit(t,project)),
        worked.filter(t=>isUnit(t,project)),inputs.find(row=>row.project===project),undefined,month,rate))];
    const used=units.filter(unit=>unit.project || unit.budget || baseline || unit.actual || unit.plannedMinutes || unit.lines.length);
    const pieces=used.length ? used : units;
    const totals=pieces.reduce((a,r)=>({variable:a.variable+r.variable,fixed:a.fixed+r.fixed,actual:a.actual+r.actual,
      plannedMinutes:a.plannedMinutes+r.plannedMinutes,rework:a.rework+r.rework,overdue:a.overdue+r.overdue}),
      {variable:0,fixed:0,actual:0,plannedMinutes:0,rework:0,overdue:0});
    const contract=contracts.get(company);
    const merged=mergeAmounts(pieces);
    rows.push(finish({...units[0],...merged,...totals,name:account.name,monthly:contract?.monthly??null,oneTime:contract?.oneTime??null,
      labor:pieces.some(row=>row.labor!==null) ? pieces.reduce((sum,row)=>sum+(row.labor??0),0) : null,
      partial:[...new Set(pieces.flatMap(row=>row.partial))],lines:pieces.flatMap(row=>row.lines.map(line=>({...line,id:row.project+":"+line.id}))),
      budget:accountBudget}));
    allProjects.push(...pieces);
  }
  const selection=pool?.data.companies || [];
  const weights=rows.filter(row=>!selection.length || selection.includes(row.company)).map(row=>
    ({id:row.company,weight:pool?.data.method==="Horas realizadas" ? row.actual : 1}));
  const apportioned=pool ? allocate(pool.data.amount,weights) : new Map<string,number>();
  for(const row of rows) {
    row.allocated=apportioned.get(row.company) ?? 0;
    row.allocationBase=weights.find(weight=>weight.id===row.company)?.weight??0;
    row.allocationBasis=pool?.data.method??"";
    if(row.allocated) row.lines.push({id:"pool",label:"Fixos compartilhados · "+pool!.data.method,amount:row.allocated,kind:"Rateio"});
    finish(row);
    const pieces=allProjects.filter(piece=>piece.company===row.company);
    const parts=allocate(row.allocated,pieces.map(piece=>({id:piece.project,weight:pool?.data.method==="Horas realizadas" ? piece.actual : 1})));
    for(const piece of pieces) {
      piece.allocated=parts.get(piece.project)??0;
      piece.allocationBase=pool?.data.method==="Horas realizadas" ? piece.actual : 1;
      piece.allocationBasis=row.allocationBasis;
      if(piece.allocated)piece.lines.push({id:"pool",label:"Parcela dos fixos alocados à conta",amount:piece.allocated,kind:"Rateio"});
      finish(piece);
    }
  }
  return {month,rows,projects:allProjects,pool,unallocated:(pool?.data.amount??0)-rows.reduce((sum,row)=>sum+row.allocated,0),
    generated:new Date().toISOString()};
}
