import { readJsonRequest, RequestBodyError } from "../../../lib/http-body";
import { z } from "zod";
import { validDate } from "../../carteira/csv";
import { latestRecord } from "../../carteira/p10-server";
import { monday } from "../../carteira/model";
import { fail, reply, sameOrigin } from "../../conteudo/server";
import { offsetDay, today } from "../../crm/model";
import { accountScope, canAccessAccount, getCrmMember } from "../../crm/session";
import { projectAccess } from "../../projetos/access";
import { taskFields } from "../../projetos/actions";
import { taskById,taskWriteScope,visibleTasks as readVisibleTasks } from "../../execucao/p13-tasks";
import { insertDeliveryTask } from "../../execucao/task-create";
import { taskKinds, taskStatuses, type Delivery } from "../../execucao/model";

import { activeClient, archiveConflictMessage, isArchiveConflict } from "../../lixeira/server";

export const dynamic = "force-dynamic";
const date = z.string().refine(validDate);
const monthOf = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).refine((month) => validDate(month + "-01"));
const id = z.string().trim().min(1).max(180);
const amount = z.number().int().min(0).max(9999999999);
const minutes = z.number().int().min(0).max(100_000);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), id: z.string().uuid(), company: id, owner: id, title: z.string().trim().min(1).max(240),
    kind: z.enum(taskKinds), due: date, estimate: minutes.nullable() }),
  z.object({ action: z.literal("update"), id, revision: z.number().int().positive(), owner: id,
    status: z.enum(taskStatuses), due: date.or(z.literal("")), estimate: minutes.nullable(), actual: minutes.nullable(), details: taskFields.optional() }),
  z.object({ action: z.literal("capacity"), week: date.refine((week) => week === monday(week)), minutes: minutes.max(24 * 60 * 7) }),
  z.object({ action: z.literal("finance"), company: id, month: monthOf, revenue: amount, costs: amount, hourly: amount, revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1).default(0) }),
]);

export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para abrir a execução.", 401);
    const day = today(), week = monday(day), end = offsetDay(week, 6);
    const query = new URL(request.url).searchParams;
    const month = query.get("mes") || day.slice(0, 7);
    if (!monthOf.safeParse(month).success) return fail("Mês inválido.");
    const base = month + "-01";
    const until = new Date(base + "T12:00:00Z");
    until.setUTCMonth(until.getUTCMonth() + 1);
    const limit = until.toISOString().slice(0, 10);
    const { db } = session;
    const allowed = accountScope(session, "a.company");
    const filters = query.get("cliente");
    const taskId = query.get("tarefa");
    const overdue = query.get("vista")==="vencidas";
    if (taskId !== null && !id.safeParse(taskId).success) return fail("Tarefa inválida.");
    const archived = filters && await db.prepare(`SELECT 1 FROM crm_accounts a
      WHERE a.company=? AND (${allowed.sql}) AND NOT (${activeClient("a.company")})`)
      .bind(filters, ...allowed.args).first();
    const account = archived ? { sql: `(${allowed.sql}) AND a.company=?`, args: [...allowed.args, filters] }
      : { sql: `(${allowed.sql}) AND ${activeClient("a.company")}`, args: allowed.args };
    const task = accountScope(session, "t.company");
    const taskFilter = archived && taskId === null && !overdue ? { sql: `(${task.sql}) AND t.company=?`, args: [...task.args, filters] }
      : { sql: `(${task.sql}) AND ${activeClient("t.company")}`, args: task.args };
    const projectId=query.get("projeto");
    const owner=query.get("responsavel");
    const view=query.get("recorte");
    const visible=readVisibleTasks(session,archived && taskId===null && !overdue ? filters || "" : "");
    const visibleTasks=visible.sql;
    const visibleArgs=visible.args;
    const windows:Record<string,{sql:string;args:string[]}>={
      hoje:{sql:"AND t.due=? AND t.status<>'Concluída'",args:[day]},
      semana:{sql:"AND t.due BETWEEN ? AND ? AND t.status<>'Concluída'",args:[week,end]},
      atrasadas:{sql:"AND t.due<>'' AND t.due<? AND t.status<>'Concluída'",args:[day]},
      bloqueadas:{sql:"AND t.status='Bloqueada'",args:[]},
      semPrazo:{sql:"AND t.due='' AND t.status<>'Concluída'",args:[]},
    };
    const recorte=view && Object.hasOwn(windows,view) ? windows[view] : undefined;
    const scopeClause="(? IS NULL OR t.company=?) AND (? IS NULL OR t.id=?) AND (? IS NULL OR t.project=?) AND (? IS NULL OR t.owner=?)";
    const scopeArgs=[...visibleArgs,filters,filters,taskId,taskId,projectId,projectId,owner,owner];
    const taskList=`${scopeClause} ${recorte?.sql || ""}
      ${overdue ? "AND t.owner=? AND t.status<>'Concluída' AND t.due<>'' AND t.due<?" : ""}`;
    const taskListArgs=[...scopeArgs,...(recorte?.args||[]),...(overdue ? [session.id,day] : [])];
    const page = taskId ? 1 : Math.max(1, Math.min(1000, Number.parseInt(query.get("pagina") || "", 10) || 1));
    const tasks = await db.batch<Record<string, unknown>>([
      db.prepare(`SELECT t.*,d.description,d.priority,d.checklist,r.id minute,
        CASE WHEN r.id IS NOT NULL THEN l.decision END decision,
        p.id p10Project,p.title p10ProjectTitle, display.title linkedTitle FROM (${visibleTasks}) t
        LEFT JOIN task_details d ON d.task=t.id
        LEFT JOIN carteira_task_links l ON l.task=t.id AND l.company=t.company
        LEFT JOIN carteira_records r ON r.id=l.minute AND r.kind='minute' AND r.company=t.company
          AND ${latestRecord("r")} AND (json_extract(r.data,'$.status')<>'Rascunho' OR r.creator=? OR ?)
        LEFT JOIN projects p ON p.id=l.project AND ${projectAccess(session,"p","active").sql}
        LEFT JOIN projects display ON display.id=t.project
        WHERE ${taskList} ORDER BY t.status='Concluída',t.due,t.id LIMIT 48 OFFSET ?`)
        .bind(...visibleArgs, session.id, Number(session.admin), ...projectAccess(session,"p","active").args, ...taskListArgs.slice(visibleArgs.length), (page - 1) * 48),
      db.prepare(`SELECT a.company id,c.name FROM crm_accounts a JOIN crm_companies c ON c.id=a.company
        WHERE ${account.sql} ORDER BY c.name`).bind(...account.args),
      db.prepare("SELECT id,name FROM crm_members ORDER BY name"),
      db.prepare(`WITH workload AS (
          SELECT t.owner,count(*) pending,sum(t.status='Bloqueada') blocked,sum(t.due<?) overdue,
            coalesce(sum(t.estimate),0) estimated,sum(t.estimate IS NULL) unestimated
          FROM delivery_tasks t WHERE ${task.sql} AND ${activeClient('t.company')} AND t.status<>'Concluída' AND t.due<=? GROUP BY t.owner
        ), owners AS (
          SELECT owner FROM workload UNION SELECT ? UNION SELECT member FROM delivery_capacity WHERE week=? AND ?
        )
        SELECT o.owner,coalesce(w.pending,0) pending,coalesce(w.blocked,0) blocked,coalesce(w.overdue,0) overdue,
          coalesce(w.estimated,0) estimated,coalesce(w.unestimated,0) unestimated,p.minutes available
        FROM owners o LEFT JOIN workload w ON w.owner=o.owner LEFT JOIN delivery_capacity p ON p.member=o.owner AND p.week=?
        ORDER BY blocked DESC,overdue DESC,estimated DESC,o.owner`).bind(day, ...task.args, end, session.id, week, Number(session.admin), week),
      db.prepare(`WITH contracted AS (
          SELECT d.company,sum(d.monthly) recurring FROM crm_deals d JOIN crm_handoffs h ON h.deal=d.id
          JOIN crm_accounts a ON a.company=d.company WHERE ${account.sql} AND d.status='Ganho' AND a.since<? AND
          EXISTS(SELECT 1 FROM crm_activities r WHERE r.deal=d.id AND r.kind='Venda ganha' AND r.at<?) GROUP BY d.company
        ), delivered AS (
          SELECT t.company,sum(coalesce(t.actual,0)) actual,sum(t.actual IS NULL) missing,count(*) completed
          FROM delivery_tasks t WHERE ${taskFilter.sql} AND t.completed>=? AND t.completed<? GROUP BY t.company
        )
        SELECT a.company,k.recurring,f.revenue,f.costs,f.hourly,coalesce(f.revision,0) revision,coalesce(d.actual,0) actual,
          coalesce(d.missing,0) missing,coalesce(d.completed,0) completed
        FROM crm_accounts a LEFT JOIN contracted k ON k.company=a.company
        LEFT JOIN delivered d ON d.company=a.company LEFT JOIN delivery_finance f ON f.company=a.company AND f.month=?
        WHERE ${account.sql} ORDER BY a.company`).bind(...account.args, limit, limit + "T03:00:00", ...taskFilter.args, base, limit, month, ...account.args),
      db.prepare(`SELECT count(*) total FROM (${visibleTasks}) t WHERE ${taskList}`).bind(...taskListArgs),
      db.prepare(`SELECT count(*) FILTER(WHERE t.due=?) today,count(*) FILTER(WHERE t.due BETWEEN ? AND ?) week,
        count(*) FILTER(WHERE t.due<>'' AND t.due<?) overdue,count(*) FILTER(WHERE t.status='Bloqueada') blocked
        FROM (${visibleTasks}) t WHERE ${scopeClause} AND t.status<>'Concluída'`).bind(day,week,end,day,...scopeArgs),
    ]);
    if (taskId && !tasks[0].results.length) return fail("Tarefa indisponível.",404);
    return reply({
      tasks: tasks[0].results.map(({ p10Project, p10ProjectTitle, linkedTitle, ...row })=>({...row, project: row.project || p10Project, projectTitle: row.projectTitle || linkedTitle || p10ProjectTitle, checklist:row.checklist ? JSON.parse(String(row.checklist)) : []})), total: Number(tasks[5].results[0]?.total || 0), accounts: tasks[1].results,
      stats:tasks[6].results[0], members: tasks[2].results, capacity: tasks[3].results, finance: tasks[4].results, month, week, today: day, admin: session.admin && !archived, me: session.id, readOnly: !!archived,
    } as unknown as Delivery);
  } catch {
    return fail("Não foi possível carregar a execução.", 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para alterar a execução.", 401);
    const checked = command.safeParse(await readJsonRequest(request));
    if (!checked.success) return fail("Confira os dados de execução.");
    const commandValue = checked.data;
    const { db } = session;
    if (commandValue.action === "capacity") {
      await db.prepare(`INSERT INTO delivery_capacity(member,week,minutes) VALUES(?,?,?)
        ON CONFLICT(member,week) DO UPDATE SET minutes=excluded.minutes`).bind(session.id, commandValue.week, commandValue.minutes).run();
      return reply({ ok: true });
    }
    if (commandValue.action === "finance") {
      if (!session.admin) return fail("Apenas administradores podem registrar valores financeiros.", 403);
      const { company, month, revenue, costs, hourly, revision } = commandValue;
      const saved = revision === 0
        ? await db.prepare(`INSERT INTO delivery_finance(company,month,revenue,costs,hourly)
            SELECT company,?,?,?,? FROM crm_accounts WHERE company=? AND ${activeClient("company")} ON CONFLICT(company,month) DO NOTHING`)
            .bind(month, revenue, costs, hourly, company).run()
        : await db.prepare(`UPDATE delivery_finance SET revenue=?,costs=?,hourly=?,revision=revision+1
            WHERE company=? AND month=? AND revision=? AND ${activeClient("delivery_finance.company")}`).bind(revenue, costs, hourly, company, month, revision).run();
      if (saved.meta.changes) return reply({ ok: true, revision: revision + 1 });
      const current = await db.prepare("SELECT revenue,costs,hourly,revision FROM delivery_finance WHERE company=? AND month=?")
        .bind(company, month).first<{ revenue: number; costs: number; hourly: number; revision: number }>();
      if (current?.revision === revision + 1 && current.revenue === revenue && current.costs === costs && current.hourly === hourly)
        return reply({ ok: true, revision: current.revision });
      return current ? fail("Os valores foram alterados em outra sessão. Recarregue a execução.", 409) : fail("Registro financeiro indisponível.", 404);
    }
    if (!(await db.prepare("SELECT 1 FROM crm_members WHERE id=?").bind(commandValue.owner).first()))
      return fail("Selecione um responsável válido.");
    if (commandValue.action === "create") {
      const { id, company, owner, title, kind, due, estimate } = commandValue;
      if (!(await canAccessAccount(session, company))) return fail("Cliente indisponível.", 404);
      if (!(await db.prepare("SELECT 1 FROM crm_accounts WHERE company=?").bind(company).first()))
        return fail("Cliente indisponível.", 404);
      try {
        await insertDeliveryTask(db, commandValue).run();
        return reply({ ok: true }, 201);
      } catch (error) {
        if (!/unique/i.test(String(error))) throw error;
      }
      const prior = await db.prepare("SELECT 1 FROM delivery_tasks WHERE id=? AND company=? AND owner=? AND title=? AND kind=? AND due=? AND estimate IS ?")
        .bind(id, company, owner, title, kind, due, estimate).first();
      return prior ? reply({ ok: true }) : fail("O pedido foi alterado. Recarregue e tente novamente.", 409);
    }
    const { id: taskId, revision, owner, status, due, estimate, actual, details } = commandValue;
    const task=await taskById(session,taskId);
    if(!task)return fail("Tarefa indisponível ou alterada em outra sessão. Recarregue a execução.",409);
    const table=task.taskTable;
    const scope=taskWriteScope(session,table,owner);
    const protectedActual=actual===task.actual ? "1=1" : "NOT EXISTS(SELECT 1 FROM execution_records er WHERE er.kind='effort' AND er.task="+table+".id)";
    const commands = [db.prepare(`UPDATE ${table} SET owner=?,status=?,due=?,estimate=?,actual=?,
      completed=CASE WHEN ?='Concluída' THEN coalesce(completed,?) END,revision=revision+1
      WHERE id=? AND revision=? AND ${scope.sql} AND ${protectedActual}`)
      .bind(owner,status,due,estimate,actual,status,today(),taskId,revision,...scope.args)];
    if (details) commands.push(db.prepare(`INSERT INTO task_details(task,description,priority,checklist)
      SELECT ?,?,?,? WHERE changes()=1 ON CONFLICT(task) DO UPDATE SET
      description=excluded.description,priority=excluded.priority,checklist=excluded.checklist`)
      .bind(taskId,details.description,details.priority,JSON.stringify(details.checklist)));
    const [changed] = await db.batch(commands);
    return changed.meta.changes ? reply({ ok: true }) : fail("Tarefa indisponível ou alterada em outra sessão. Recarregue a execução.", 409);
  } catch (error) {
    if (isArchiveConflict(error)) return fail(archiveConflictMessage, 409);
    if (error instanceof RequestBodyError) return fail(error.message, error.status);
    return fail("Não foi possível salvar a execução.", 503);
  }
}
