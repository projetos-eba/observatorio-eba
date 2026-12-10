import { offsetDay,today } from "../crm/model";
import { accountScope,type WorkspaceSession } from "../crm/session";
import { activeClient } from "../lixeira/server";
import { projectAccess } from "../projetos/access";
import { nextOccurrence,type Context,type RecordEntry,type Series } from "./p13-model";
import { latestRecords } from "./p13-records";

export function scopedSeries(session:WorkspaceSession){
  const account=accountScope(session,"r.company"),project=projectAccess(session,"p","active");
  return latestRecords<Series>(session.db,"series",`
    (r.project<>'' AND EXISTS(SELECT 1 FROM projects p WHERE p.id=r.project AND ${project.sql}))
    OR (r.project='' AND r.company<>'' AND ${activeClient("r.company")} AND ${account.sql})
    OR (r.project='' AND r.company='' AND (?=1 OR r.actor=? OR r.member=?))`,
    [...project.args,...account.args,Number(session.admin),session.id,session.id]);
}

export function insertTaskStatements(db:D1Database,task:{
  id:string;context:Context;owner:string;creator:string;title:string;due:string;estimate:number|null;
  checklist:string[];kind:string;guard:string;args:(string|number|null)[];command:string;
}){
  const {id,context,owner,creator,title,due,estimate,checklist,kind,guard,args,command}=task;
  const statements:D1PreparedStatement[]=[];
  if(context.company) statements.push(db.prepare(`INSERT OR IGNORE INTO delivery_tasks(id,company,owner,title,kind,status,due,estimate,revision)
    SELECT ?,?,?,?,?,'A fazer',?,?,1 WHERE ${guard}`).bind(id,context.company,owner,title,kind,due,estimate,...args));
  else if(context.project) statements.push(db.prepare(`INSERT OR IGNORE INTO internal_tasks(id,project,owner,title,kind,status,due,estimate,revision)
    SELECT ?,?,?,?,?,'A fazer',?,?,1 WHERE ${guard}`).bind(id,context.project,owner,title,kind,due,estimate,...args));
  else statements.push(db.prepare(`INSERT OR IGNORE INTO execution_personal_tasks(id,creator,owner,title,kind,due,estimate)
    SELECT ?,?,?,?,?,?,? WHERE ${guard}`).bind(id,creator,owner,title,kind,due,estimate,...args));
  if(checklist.length){
    const items=checklist.map(text=>({id:crypto.randomUUID(),text,done:false}));
    statements.push(db.prepare(`INSERT OR IGNORE INTO task_details(task,description,priority,checklist)
      SELECT ?,'','Média',? WHERE ${guard}`).bind(id,JSON.stringify(items),...args));
  }
  if(context.project){
    statements.push(db.prepare(`INSERT OR IGNORE INTO project_links(project,kind,scope,target,linked,revision,command)
      SELECT ?,'task',?,?,1,1,? WHERE ${guard}`).bind(context.project,context.company,id,command,...args));
    statements.push(db.prepare(`INSERT OR IGNORE INTO project_events(command,project,author,action,detail,target,at)
      SELECT ?,?,?,'Tarefa criada','',?,? WHERE ${guard}`)
      .bind(command,context.project,creator,JSON.stringify({kind:"task",scope:context.company,id}),new Date().toISOString(),...args));
  }
  return statements;
}

async function generate(session:WorkspaceSession,row:RecordEntry<Series>,day:string){
  const {db}=session;
  const id=crypto.randomUUID(),command=crypto.randomUUID();
  const context={company:row.company,project:row.project};
  const authorized=projectAccess(session,"p","active");
  const account=accountScope(session,"r.company");
  const guard=`EXISTS(SELECT 1 FROM execution_records r WHERE r.kind='series' AND r.id=? AND r.revision=?
    AND NOT EXISTS(SELECT 1 FROM execution_records n WHERE n.kind='series' AND n.id=r.id AND n.revision>r.revision)
    AND json_extract(r.data,'$.active')=1 AND (
      (r.project<>'' AND EXISTS(SELECT 1 FROM projects p WHERE p.id=r.project AND ${authorized.sql}
        AND (p.owner=r.member OR EXISTS(SELECT 1 FROM project_members pm WHERE pm.project=p.id AND pm.member=r.member))))
      OR (r.project='' AND r.company<>'' AND ${activeClient("r.company")} AND ${account.sql})
      OR (r.project='' AND r.company='' AND (?=1 OR r.actor=? OR r.member=?))))`;
  const statements=[db.prepare(`INSERT OR IGNORE INTO execution_occurrences(series,day,task) SELECT ?,?,? WHERE ${guard}`)
    .bind(row.id,day,id,row.id,row.revision,...authorized.args,...account.args,Number(session.admin),session.id,session.id),
    ...insertTaskStatements(db,{id,context,creator:row.actor,owner:row.data.owner,title:row.data.title,due:day,estimate:row.data.estimate,
      checklist:row.data.checklist,kind:"Solicitação",guard:"EXISTS(SELECT 1 FROM execution_occurrences WHERE task=?)",args:[id],command})];
  return (await db.batch(statements))[0].meta.changes>0;
}

async function lastOccurrence(db:D1Database,id:string){
  return db.prepare("SELECT max(day) FROM execution_occurrences WHERE series=?").bind(id).first<string>("max(day)");
}

function dueAfter(row:RecordEntry<Series>,last:string|null) {
  const effective=row.data.effective;
  return nextOccurrence(row.data,last && last>=effective ? offsetDay(last,1) : effective);
}

export async function hasPendingSeries(session:WorkspaceSession,series:RecordEntry<Series>[]){
  const active=series.filter(row=>row.data.active && row.data.effective<=today());
  if(!active.length)return false;
  const items=await session.db.prepare(`SELECT o.series,max(o.day) latest FROM execution_occurrences o
    WHERE o.series IN (SELECT value FROM json_each(?)) GROUP BY o.series`)
    .bind(JSON.stringify(active.map(row=>row.id))).all<{series:string;latest:string}>();
  const index=new Map(items.results.map(row=>[row.series,row.latest]));
  return active.some(row=>dueAfter(row,index.get(row.id)||null)<=today());
}

export async function syncSeries(session:WorkspaceSession){
  let count=0,attempts=0;
  const day=today();
  for(const row of await scopedSeries(session)){
    if(!row.data.active || row.data.effective>day)continue;
    let next=dueAfter(row,await lastOccurrence(session.db,row.id));
    while(next<=day){
      if(attempts>=30)return {count,more:true};
      attempts++;
      if(await generate(session,row,next))count++;
      else break;
      next=nextOccurrence(row.data,offsetDay(next,1));
    }
  }
  return {count,more:false};
}
