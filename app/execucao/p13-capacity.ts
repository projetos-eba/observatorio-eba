import { monday } from "../carteira/model";
import { offsetDay,today } from "../crm/model";
import type { WorkspaceSession } from "../crm/session";
import type { CapacityRow,Effort,EffortRow,RecordEntry,TaskTable,Booking } from "./p13-model";
import type { TaskRow } from "./p13-tasks";
import { latestRecords } from "./p13-records";

type EffortData=Effort & {legacyMinutes?:number;legacyDay?:string;legacyMember?:string};

export async function workRecords(session:WorkspaceSession,tasks:TaskRow[],through:string) {
  const {db}=session;
  const ids=new Map(tasks.map(task=>[task.id,task]));
  const taskIds=JSON.stringify([...ids.keys()]);
  const hasTask="task IN (SELECT value FROM json_each(?))";
  const [efforts,bookings]=await Promise.all([
    latestRecords<EffortData>(db,"effort",hasTask,[taskIds]),
    latestRecords<Booking>(db,"booking",hasTask+" AND period<=?",[taskIds,through]),
  ]);
  const bridges=new Map<string,RecordEntry<EffortData>>();
  const result:EffortRow[]=[];
  for(const row of efforts){
    const task=ids.get(row.task);
    if(!task)continue;
    if(row.data.legacyMinutes!==undefined || row.data.legacyDay==="") bridges.set(row.task,row);
    if(row.period<=through && !row.data.voided)result.push({...row,title:task.title});
  }
  for(const task of tasks){
    const bridge=bridges.get(task.id);
    const day=bridge ? bridge.data.legacyDay : task.completed;
    const minutes=bridge ? bridge.data.legacyMinutes : task.actual;
    if(!day || day>through || minutes===null || minutes===undefined)continue;
    const member=bridge?.data.legacyMember || task.owner;
    result.push({id:"legacy-"+task.id,revision:0,task:task.id,company:task.company,project:task.project,member,period:day,
      actor:"",created:day,title:task.title,data:{activity:"Saldo de horas legado",day,minutes,legacy:true,voided:false,notes:"",rework:false}});
  }
  return {efforts:result.sort((a,b)=>b.period.localeCompare(a.period)),bookings,logged:new Set(efforts.map(row=>row.task))};
}

function blank(id:string,name:string):CapacityRow {
  return {id,name,available:null,estimated:0,committed:0,actual:0,unestimated:0,bookedTasks:[],uncommitted:0,overdue:0,blocked:0,rework:0};
}

export async function capacity(session:WorkspaceSession,tasks:TaskRow[],efforts:EffortRow[],bookings:RecordEntry<Booking>[],
  names:Map<string,string>,week:string,weeks:number,owner:string,project:string) {
  const end=offsetDay(week,weeks*7-1),day=today();
  const select=(task:TaskRow)=>!project || task.project===project;
  const inPeriod=(day:string)=>day>=week && day<=end;
  const availability=await session.db.prepare("SELECT member,sum(minutes) minutes,count(*) days FROM delivery_capacity WHERE week BETWEEN ? AND ? GROUP BY member")
    .bind(week,end).all<{member:string;minutes:number;days:number}>();
  const result=new Map<string,CapacityRow>();
  function ensure(id:string) {
    if(!result.has(id))result.set(id,blank(id,names.get(id)||"Pessoa"));
    return result.get(id)!;
  }
  if(!owner || owner===session.id)ensure(session.id);
  for(const row of availability.results){
    if(owner && row.member!==owner)continue;
    if(session.admin || row.member===session.id)ensure(row.member);
    if(!project && row.days===weeks && result.has(row.member))ensure(row.member).available=row.minutes;
  }
  const taskById=new Map(tasks.filter(select).map(task=>[task.id,task]));
  const booked=new Set<string>();
  for(const entry of bookings){
    const task=taskById.get(entry.task);
    if(!task || !inPeriod(entry.period) || !entry.data.minutes || owner && owner!==entry.member)continue;
    booked.add(entry.task);
    const row=ensure(entry.member);
    row.committed+=entry.data.minutes;
    row.bookedTasks.push({id:entry.task,title:task.title,minutes:entry.data.minutes});
  }
  for(const task of taskById.values()){
    if(owner && task.owner!==owner)continue;
    const planned=task.due && inPeriod(task.due);
    if(!planned && !booked.has(task.id))continue;
    const row=ensure(task.owner);
    if(task.estimate===null)row.unestimated++;
    else row.estimated+=task.estimate;
    if(!booked.has(task.id) && task.status!=="Concluída")row.uncommitted++;
    if(task.status==="Bloqueada")row.blocked++;
    if(task.status!=="Concluída" && task.due && task.due<day)row.overdue++;
  }
  for(const effort of efforts){
    if(!taskById.has(effort.task) || !inPeriod(effort.period) || owner && owner!==effort.member)continue;
    const row=ensure(effort.member);
    row.actual+=effort.data.minutes;
    if(effort.data.rework)row.rework+=effort.data.minutes;
  }
  if(!project)for(const row of availability.results) {
    if(row.days===weeks && result.has(row.member) && (session.admin || row.member===session.id))ensure(row.member).available=row.minutes;
  }
  const rows=[...result.values()].sort((a,b)=>b.committed-a.committed || a.name.localeCompare(b.name,"pt-BR"));
  const totals=blank("total","Equipe");
  for(const row of rows){
    totals.estimated+=row.estimated;totals.committed+=row.committed;totals.actual+=row.actual;
    totals.unestimated+=row.unestimated;totals.uncommitted+=row.uncommitted;totals.overdue+=row.overdue;
    totals.blocked+=row.blocked;totals.rework+=row.rework;
  }
  totals.available=rows.every(row=>row.available!==null) ? rows.reduce((sum,row)=>sum+(row.available??0),0) : null;
  return {rows,totals,efforts:efforts.filter(e=>inPeriod(e.period) && taskById.has(e.task) && (!owner || e.member===owner))
    .filter(e=>session.admin || e.member===session.id || !!taskById.get(e.task)).slice(0,150)};
}

export const bookingId=(task:string,week:string)=>task+"~"+monday(week);
export function isTaskTable(value:string):value is TaskTable {
  return ["delivery_tasks","internal_tasks","execution_personal_tasks"].includes(value);
}
