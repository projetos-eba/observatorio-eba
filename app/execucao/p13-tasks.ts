import { accountScope, type WorkspaceSession } from "../crm/session";
import { activeClient } from "../lixeira/server";
import { projectAccess } from "../projetos/access";
import type { Context,TaskTable } from "./p13-model";

export type TaskRow = Context & {
  id:string; title:string; owner:string; kind:string; status:string; due:string; estimate:number|null; actual:number|null;
  completed:string|null; revision:number; deal:string|null; projectTitle:string|null; taskTable:TaskTable;
};
export type TaskSQL = {sql:string;args:(string|number|null)[]};

export function personalScope(session:WorkspaceSession,alias:string) {
  return session.admin ? {sql:"1=1",args:[]} : {sql:`(${alias}.owner=? OR ${alias}.creator=?)`,args:[session.id,session.id]};
}

export function visibleTasks(session:WorkspaceSession,archivedCompany=""):TaskSQL {
  const account = accountScope(session,"t.company");
  const project = projectAccess(session,"p");
  const linked = projectAccess(session,"q");
  const personal = personalScope(session,"t");
  const fields = "t.id,t.owner,t.title,t.kind,t.status,t.due,t.estimate,t.actual,t.completed,t.revision";
  const tasks = `SELECT ${fields},t.company,t.deal,
      coalesce(at.project,(SELECT q.id FROM project_action_origins o JOIN projects q ON q.id=o.project
        WHERE o.kind='task' AND o.id=t.id AND ${linked.sql} LIMIT 1),
        (SELECT CASE WHEN count(*)=1 THEN min(q.id) END FROM project_links l JOIN projects q ON q.id=l.project
          WHERE l.kind='task' AND l.linked=1 AND l.target=t.id AND l.scope=t.company AND ${linked.sql}), '') project,
      NULL projectTitle,'delivery_tasks' taskTable
    FROM delivery_tasks t LEFT JOIN (
      SELECT l.task,q.id project FROM carteira_task_links l JOIN projects q ON q.id=l.project WHERE ${linked.sql}
    ) at ON at.task=t.id
    WHERE (${account.sql}) AND ${archivedCompany ? "t.company=?" : activeClient("t.company")}`;
  if (archivedCompany) return {sql:tasks,args:[...linked.args,...linked.args,...linked.args,...account.args,archivedCompany]};
  return {
    sql:`${tasks}
      UNION ALL SELECT ${fields},'' company,NULL deal,t.project,p.title,'internal_tasks' taskTable
        FROM internal_tasks t JOIN projects p ON p.id=t.project WHERE ${project.sql}
      UNION ALL SELECT ${fields},'' company,NULL deal,'' project,NULL projectTitle,'execution_personal_tasks' taskTable
        FROM execution_personal_tasks t WHERE ${personal.sql}`,
    args:[...linked.args,...linked.args,...linked.args,...account.args,...project.args,...personal.args],
  };
}

export async function taskById(session:WorkspaceSession,id:string):Promise<TaskRow|null> {
  const tasks=visibleTasks(session);
  return session.db.prepare(`SELECT * FROM (${tasks.sql}) WHERE id=?`).bind(...tasks.args,id).first<TaskRow>();
}

export async function projectForExecution(session:WorkspaceSession,id:string,owner?:string) {
  const scope = projectAccess(session,"p","active");
  const extra = owner ? ` AND (p.owner=? OR EXISTS(SELECT 1 FROM project_members m WHERE m.project=p.id AND m.member=?))` : "";
  return session.db.prepare(`SELECT p.id,p.company,p.title FROM projects p WHERE p.id=? AND ${scope.sql}${extra}`)
    .bind(id,...scope.args,...(owner ? [owner,owner] : [])).first<{id:string;company:string|null;title:string}>();
}

export function taskWriteScope(session:WorkspaceSession, table:TaskTable, owner:string) {
  if (table==="internal_tasks") {
    const scope=projectAccess(session,"p","active");
    return {sql:`EXISTS(SELECT 1 FROM projects p WHERE p.id=internal_tasks.project AND ${scope.sql}
      AND (p.owner=? OR EXISTS(SELECT 1 FROM project_members m WHERE m.project=p.id AND m.member=?)))`,args:[...scope.args,owner,owner]};
  }
  if (table==="execution_personal_tasks") {
    const scope=personalScope(session,table);
    return {sql:`(${scope.sql}) AND owner=?`,args:[...scope.args,owner]};
  }
  const scope=accountScope(session,table+".company");
  return {sql:`(${scope.sql}) AND ${activeClient(table+".company")}`,args:scope.args};
}
