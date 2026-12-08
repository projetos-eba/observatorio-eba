import { type z } from "zod";
import { folded } from "../../lib/sql-search";
import { canAccessBrand, type WorkspaceSession } from "../crm/session";
import { normalize } from "../crm/model";
import { companiesFor, conflict, missing, SpaceError } from "../meu-espaco/server";
import { globalSearch, recordVisibility as linkSource, resolveRecords } from "../workspace/records.server";
import { recordKey, recordKinds, type RecordRef } from "../workspace/records";
import { compatible, projectAccess } from "./access";
import { type projectCommand, type linkCommand } from "./contract";
import { projectRef, type ContextData, type DeliveryStep, type Option, type ProjectCard, type ProjectDetail, type ProjectList, type ProjectStatus } from "./model";

type Row = {
  id: string; owner: string; creator: string; type: ProjectCard["type"]; ownerName: string; company: string | null; companyName: string | null;
  title: string; objective: string; category: ProjectCard["category"]; due: string;
  status: ProjectStatus; previous_status: ProjectStatus | null; deliveries: string; step: number; revision: number;
};
type Link = { project: string; kind: RecordRef["kind"]; scope: string; target: string; linked: number; revision: number };
type Event = { command: string; action: string; detail: string; at: string; target: string };
const columns = `SELECT p.*,m.name ownerName,c.name companyName FROM projects p
  JOIN crm_members m ON m.id=p.owner LEFT JOIN crm_companies c ON c.id=p.company`;
const deliveries = (row: Row) => JSON.parse(row.deliveries) as DeliveryStep[];
const linkRef = (link: Link): RecordRef => ({ kind:link.kind, id:link.target, scope:link.scope });

export async function readProject(session: WorkspaceSession, id: string, mode: "active" | "read" | "manage" = "read") {
  const scope = projectAccess(session,"p",mode);
  const row = await session.db.prepare(`${columns} WHERE p.id=? AND ${scope.sql}`).bind(id,...scope.args).first<Row>();
  if (!row) throw missing();
  return row;
}

export function projectTeam(session: WorkspaceSession, row: Row) {
  const company = row.company;
  const allowed = company ? "(" + memberAccount("m.id") + " OR (?=1 AND m.id=?))" : "1=1";
  return session.db.prepare(`SELECT m.id,m.name FROM crm_members m WHERE (
    m.id=? OR EXISTS(SELECT 1 FROM project_members pm WHERE pm.project=? AND pm.member=m.id)) AND ${allowed}
    ORDER BY m.id=? DESC,m.name,m.id`).bind(row.owner,row.id,...(company ? [company,company,company,Number(session.admin),session.id] : []),row.owner).all<Option>()
    .then(result=>result.results);
}

function memberAccount(member: string) {
  return `(EXISTS(SELECT 1 FROM workspace_permissions w WHERE w.member=${member} AND
    (w.scope='admin' OR w.scope='account' AND w.target=?))
    OR EXISTS(SELECT 1 FROM crm_deals d WHERE d.owner=${member} AND d.company=?)
    OR EXISTS(SELECT 1 FROM crm_handoffs h WHERE h.lead=${member} AND h.company=?))`;
}

async function directory(session: WorkspaceSession) {
  return (await session.db.prepare("SELECT id,name FROM crm_members ORDER BY name,id").all<Option>()).results;
}

function encode(row: Row, links: readonly Link[]): ProjectCard {
  const steps = deliveries(row);
  return {
    id:row.id, title:row.title || "Projeto sem título", objective:row.objective, company:row.company ?? "",
    companyName:row.companyName ?? "", owner:row.owner, ownerName:row.ownerName, category:row.category,type:row.type, due:row.due,
    status:row.status, revision:row.revision, completed:steps.filter(item=>item.done).length, total:steps.length,
    counts:{
      note:links.filter(item=>item.kind==="note" && item.linked).length,
      task:links.filter(item=>item.kind==="task" && item.linked).length,
      material:links.filter(item=>item.kind==="material" && item.linked).length,
    },
  };
}

async function visibleLinks(session: WorkspaceSession, rows: readonly Row[], extra: RecordRef[] = [], includeRemoved = false) {
  const raw = rows.length ? (await session.db.prepare(`SELECT l.* FROM project_links l LEFT JOIN project_events e ON e.command=l.command
    WHERE l.project IN (SELECT value FROM json_each(?)) AND (? OR l.linked=1)
    ORDER BY l.linked DESC,e.at DESC,l.kind,l.target`).bind(JSON.stringify(rows.map(row=>row.id)),Number(includeRemoved)).all<Link>()).results : [];
  const map = await resolveRecords(session,[...raw.map(linkRef),...extra]);
  const companies = new Map(rows.map(row=>[row.id,row.company ?? ""]));
  return { map, links:raw.filter(link=>{
    const resolved=map.get(recordKey(linkRef(link)));
    return resolved && compatible(companies.get(link.project) ?? "",resolved.company,resolved.item.subtype==="Interna");
  }) };
}

export async function projectList(session: WorkspaceSession, params: URLSearchParams): Promise<ProjectList> {
  const q = normalize((params.get("q") ?? "").trim().slice(0,120));
  const queryStatus = params.get("status") || "Em andamento";
  const page = Math.max(1,Math.min(1000,Number.parseInt(params.get("pagina") || "",10) || 1));
  const scope = projectAccess(session,"p");
  const company = params.get("cliente") ?? "";
  const category = params.get("categoria") ?? "";
  const [result,accounts,members] = await Promise.all([
    session.db.prepare(`${columns} WHERE ${scope.sql}
      AND (p.status=? OR ?='Todos os ativos' AND p.status NOT IN ('Rascunho','Arquivado'))
      AND (?='' OR p.category=?) AND (?='' OR coalesce(p.company,'interno')=?)
      AND (?='' OR instr(${folded("p.title||' '||p.objective||' '||coalesce(c.name,'')")},?)>0)
      ORDER BY p.updated DESC,p.id LIMIT 19 OFFSET ?`)
      .bind(...scope.args,queryStatus,queryStatus,category,category,company,company,q,q,(page-1)*18).all<Row>(),
    companiesFor(session),params.has("opcoes") ? directory(session) : Promise.resolve([]),
  ]);
  const rows = result.results.slice(0,18);
  const { links } = await visibleLinks(session,rows);
  return { projects:rows.map(row=>encode(row,links.filter(link=>link.project===row.id))),accounts,members,me:session.id,next:result.results.length>18 };
}

export async function projectDetail(session: WorkspaceSession, id: string): Promise<ProjectDetail> {
  const row = await readProject(session,id);
  const [team,history] = await Promise.all([
    projectTeam(session,row),
    session.db.prepare(`SELECT command,action,detail,target,at FROM project_events WHERE project=?
      ORDER BY at DESC,command DESC LIMIT 24`).bind(id).all<Event>(),
  ]);
  const eventRefs = history.results.flatMap(event=>event.target ? [JSON.parse(event.target) as RecordRef] : []);
  const { links,map } = await visibleLinks(session,[row],eventRefs,true);
  const timeline = history.results.flatMap(event=>{
    const item = event.target ? map.get(recordKey(JSON.parse(event.target) as RecordRef)) : undefined;
    if (event.target && (!item || !compatible(row.company ?? "",item.company,item.item.subtype==="Interna"))) return [];
    return [{id:event.command,action:event.action,detail:event.detail,at:event.at,item:item?.item}];
  });
  const document = { title:row.title,type:row.type,objective:row.objective,category:row.category,due:row.due,step:row.step,
    owner:row.owner,company:row.company ?? "",members:team.filter(m=>m.id!==row.owner).map(m=>m.id),deliveries:deliveries(row) };
  const accessibleTaskIds = new Set(links.filter(link=>link.kind==="task" && link.linked).map(link=>link.target));
  document.deliveries = document.deliveries.map(item=>item.task && !accessibleTaskIds.has(item.task) ? {...item,task:undefined} : item);
  return { ...encode(row,links),document,manageable:session.admin || (row.status==="Rascunho" ? row.creator : row.owner)===session.id,team,
    records:links.flatMap(link=>{
      const entry = map.get(recordKey(linkRef(link)));
      return entry ? [{ item:entry.item,revision:link.revision,linked:!!link.linked }] : [];
    }),timeline,me:session.id,companyHref:row.company ? "/carteira?" + new URLSearchParams({vista:"contas",conta:row.company}) : "" };
}

type ProjectCommand = z.infer<typeof projectCommand>;
const event = (session: WorkspaceSession, id: string, command: string, action: string, detail: string, now: string, target = "") =>
  session.db.prepare(`INSERT INTO project_events(command,project,author,action,detail,target,at)
    SELECT ?,id,?,?,?,?,? FROM projects WHERE id=? AND command=? ON CONFLICT(command) DO NOTHING`)
    .bind(command,session.id,action,detail,target,now,id,command);

async function alreadyHandled(session: WorkspaceSession, id: string, command: string) {
  return !!await session.db.prepare("SELECT 1 FROM project_events WHERE project=? AND command=? AND author=?")
    .bind(id,command,session.id).first();
}

export async function changeProject(session: WorkspaceSession, input: ProjectCommand) {
  const { db } = session;
  const { id, command, revision } = input;
  const now = new Date().toISOString();
  const create = input.action==="save" && revision===0;
  const current = create ? undefined : await readProject(session,id,input.action==="delivery" ? "active" : "manage");
  if (await alreadyHandled(session,id,command)) return {id};
  if (current && current.revision!==revision) throw conflict();

  const changes: D1PreparedStatement[] = [];
  if (input.action==="save") {
    const d = input.document;
    if (current?.status==="Arquivado") throw conflict();
    const type = d.type ?? (d.company ? "cliente" : "interno");
    if (input.activate && current && current.status!=="Rascunho") throw conflict();
    if (type==="interno" && d.company || input.activate && type==="cliente" && !d.company) {
      throw new SpaceError("Selecione a conta do cliente antes de ativar.",400);
    }
    if (input.activate && (!d.title || !d.objective)) throw new SpaceError("Preencha o título e o objetivo antes de ativar.",400);
    if (current && current.status!=="Rascunho" && ((current.company ?? "")!==d.company || current.type!==type)) {
      throw new SpaceError("A conta é definida antes de ativar o projeto.",400);
    }
    if (d.company && !(await companiesFor(session)).some(c=>c.id===d.company)) throw missing();
    const initialAuthor = current?.creator ?? session.id;
    const members = input.activate ? [...d.members,initialAuthor] : d.members;
    const team = [...new Set(members.filter(member=>member!==d.owner))];
    const ids = [d.owner,...team];
    const allowed = await db.prepare(`SELECT count(*) total FROM crm_members m
      WHERE m.id IN (SELECT value FROM json_each(?)) ${d.company ? "AND " + memberAccount("m.id") : ""}`)
      .bind(JSON.stringify(ids),...(d.company ? [d.company,d.company,d.company] : [])).first<number>("total");
    // The configured development administrator may be the owner without a workspace_permissions row.
    const selfIncluded = session.admin && ids.includes(session.id) && d.company && !await db.prepare(
      `SELECT 1 FROM crm_members m WHERE m.id=? AND ${memberAccount("m.id")}`).bind(session.id,d.company,d.company,d.company).first();
    if ((allowed ?? 0) + Number(!!selfIncluded)!==ids.length) throw new SpaceError("Selecione pessoas com acesso ao projeto e à conta.",400);
    const status = input.activate ? "Em andamento" : current?.status ?? "Rascunho";
    const priorSteps = new Map((current ? deliveries(current) : []).map(item=>[item.id,item]));
    const steps = d.deliveries.map(item=>({...item,task:priorSteps.get(item.id)?.task}));
    const fields = [d.owner,type,d.company || null,d.title,d.objective,d.category,d.due,status,JSON.stringify(steps),d.step,command,now];
    if (current) {
      const scope=projectAccess(session,"projects","manage");
      changes.push(db.prepare(`UPDATE projects SET owner=?,type=?,company=?,title=?,objective=?,category=?,due=?,status=?,
        deliveries=?,step=?,command=?,updated=?,revision=revision+1 WHERE id=? AND revision=? AND ${scope.sql}`)
        .bind(...fields,id,revision,...scope.args));
    } else {
      changes.push(db.prepare(`INSERT INTO projects(owner,type,company,title,objective,category,due,status,deliveries,step,command,updated,id,created,creator,revision)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1) ON CONFLICT(id) DO NOTHING`).bind(...fields,id,now,initialAuthor));
    }
    changes.push(db.prepare(`DELETE FROM project_members WHERE project=? AND EXISTS(SELECT 1 FROM projects WHERE id=? AND command=?)
      AND member NOT IN (SELECT value FROM json_each(?))`).bind(id,id,command,JSON.stringify(team)));
    changes.push(db.prepare(`INSERT INTO project_members(project,member) SELECT p.id,value FROM projects p,json_each(?)
      WHERE p.id=? AND p.command=? ON CONFLICT(project,member) DO NOTHING`).bind(JSON.stringify(team),id,command));
    changes.push(event(session,id,command,input.activate ? "Projeto ativado" : create ? "Rascunho criado" : "Projeto atualizado","",now));
  } else if (current && input.action==="status") {
    const restoring = input.status==="Restaurar";
    if (current.status==="Rascunho" || restoring!== (current.status==="Arquivado")) throw conflict();
    const status = restoring ? current.previous_status ?? "Em andamento" : input.status;
    const scope = projectAccess(session,"projects","manage");
    changes.push(db.prepare(`UPDATE projects SET status=?,previous_status=?,command=?,updated=?,revision=revision+1
      WHERE id=? AND revision=? AND ${scope.sql}`)
      .bind(status,status==="Arquivado" ? current.status : null,command,now,id,revision,...scope.args));
    changes.push(event(session,id,command,restoring ? "Projeto restaurado" : "Status atualizado",status,now));
  } else if (current && input.action==="delivery") {
    const steps = deliveries(current);
    const target = steps.find(item=>item.id===input.delivery);
    if (!target) throw missing();
    if (input.task) {
      const { links } = await visibleLinks(session,[current]);
      if (!links.some(link=>link.kind==="task" && link.target===input.task)) throw missing();
    }
    const scope = projectAccess(session,"projects","active");
    const updated = steps.map(item=>item===target ? {...item,done:input.done,task:input.task===undefined ? item.task : input.task ?? undefined} : item);
    changes.push(db.prepare(`UPDATE projects SET deliveries=?,command=?,updated=?,revision=revision+1
      WHERE id=? AND revision=? AND ${scope.sql}`).bind(JSON.stringify(updated),command,now,id,revision,...scope.args));
    const action = input.task!==undefined && target.done===input.done ? "Vínculo da entrega atualizado" :
      input.done ? "Entrega concluída" : "Entrega reaberta";
    changes.push(event(session,id,command,action,target.title,now));
  }
  if (!changes.length) throw conflict();
  const saved = await db.batch(changes);
  if (!saved[0].meta.changes && !await alreadyHandled(session,id,command)) throw conflict();
  return { id };
}

export async function changeLink(session: WorkspaceSession, input: z.infer<typeof linkCommand>) {
  const row = await readProject(session,input.project,"active");
  const found = (await resolveRecords(session,[input.record])).get(recordKey(input.record));
  if (!found || !compatible(row.company ?? "",found.company,found.item.subtype==="Interna") || input.record.kind==="project") throw missing();
  const { db } = session;
  const key = [input.project,input.record.kind,input.record.scope,input.record.id];
  const prior = await db.prepare("SELECT linked,revision,command FROM project_links WHERE project=? AND kind=? AND scope=? AND target=?")
    .bind(...key).first<Link & {command:string}>();
  if (prior?.command===input.command || !!prior?.linked===input.linked) return { ok:true };
  if ((prior?.revision ?? 0)!==input.revision) throw conflict();
  const now = new Date().toISOString();
  const scope = projectAccess(session,"p","active");
  // Re-evaluate record visibility and account compatibility in the write transaction.
  const source = await linkSource(session,input.record,row.company ?? "");
  const bind = [input.project,...scope.args,row.company ?? "",...source.args];
  const guard = `EXISTS(SELECT 1 FROM projects p WHERE p.id=? AND ${scope.sql} AND coalesce(p.company,'')=?) AND ${source.sql}`;
  const write = prior
    ? db.prepare(`UPDATE project_links SET linked=?,revision=revision+1,command=? WHERE
        project=? AND kind=? AND scope=? AND target=? AND revision=? AND ${guard}`)
        .bind(Number(input.linked),input.command,...key,input.revision,...bind)
    : db.prepare(`INSERT INTO project_links(project,kind,scope,target,linked,revision,command)
        SELECT ?,?,?,?,1,1,? WHERE ${guard} ON CONFLICT(project,kind,scope,target) DO NOTHING`).bind(...key,input.command,...bind);
  const history = db.prepare(`INSERT INTO project_events(command,project,author,action,detail,target,at)
    SELECT command,project,?,?,'',?,? FROM project_links WHERE project=? AND kind=? AND scope=? AND target=? AND command=?
    ON CONFLICT(command) DO NOTHING`).bind(session.id,input.linked ? "Registro vinculado" : "Vínculo removido",JSON.stringify(input.record),now,...key,input.command);
  const [updated] = await db.batch([write,history]);
  if (!updated.meta.changes) {
    const state = await db.prepare("SELECT linked FROM project_links WHERE project=? AND kind=? AND scope=? AND target=?").bind(...key).first<Link>();
    if (!state || !!state.linked!==input.linked) throw conflict();
  }
  return { ok:true };
}


export async function readContext(session: WorkspaceSession, ref: RecordRef, search: string, only?: RecordRef["kind"], project?: string): Promise<ContextData> {
  const term = normalize(search.trim().slice(0,120));
  const { db } = session;
  if (ref.kind==="project") {
    if (ref.scope || only==="project") throw missing();
    const row = await readProject(session,ref.id);
    const { links,map } = await visibleLinks(session,[row],[],true);
    const candidates = term.length>=2 && row.status!=="Arquivado" && row.status!=="Rascunho"
      ? await globalSearch(session,term,only, { kinds:recordKinds.filter(kind=>kind!=="project"),company:row.company ?? "" }) : [];
    return { relations:links.flatMap(link=>{
      const entry=map.get(recordKey(linkRef(link)));
      return entry ? [{ item:entry.item,revision:link.revision,linked:!!link.linked }] : [];
    }),candidates:candidates.flatMap(group=>group.items),origins:[],more:candidates.some(group=>group.more) };
  }
  const origins = await db.prepare(`SELECT x.source id,x.source_kind kind,x.source_scope scope FROM project_action_origins x
    WHERE x.id=? AND x.kind=? AND x.scope=? AND x.source<>''`).bind(ref.id,ref.kind,ref.scope).all<RecordRef>();
  const map = await resolveRecords(session,[ref,...origins.results]);
  const own = map.get(recordKey(ref));
  if (!own) throw missing();
  const scope = projectAccess(session,"p","active");
  const linked = await db.prepare(`SELECT l.* FROM project_links l JOIN projects p ON p.id=l.project
    WHERE l.kind=? AND l.scope=? AND l.target=? AND ${scope.sql}
    AND (?='' OR p.company=?) AND (?=0 OR p.company IS NULL) ORDER BY l.linked DESC,p.title,p.id`)
    .bind(ref.kind,ref.scope,ref.id,...scope.args,own.company,own.company,Number(own.item.subtype==="Interna")).all<Link>();
  const projects = await resolveRecords(session,linked.results.map(link=>projectRef(link.project)));
  const matches = term.length>=2 ? await db.prepare(`${columns} WHERE ${scope.sql}
    AND (?='' OR p.company=?) AND (?=0 OR p.company IS NULL)
    AND instr(${folded("p.title||' '||coalesce(c.name,'')")},?)>0 ORDER BY p.title,p.id LIMIT 17`)
    .bind(...scope.args,own.company,own.company,Number(own.item.subtype==="Interna"),term).all<Row>() : undefined;
  const result: ContextData = {
    item:own.item,relations:linked.results.flatMap(link=>{
      const p = projects.get(recordKey(projectRef(link.project)));
      return p ? [{item:p.item,linked:!!link.linked,revision:link.revision}] : [];
    }),candidates:matches?.results.slice(0,16).map(row=>({ ...projectRef(row.id),title:row.title,excerpt:row.companyName ?? "",
      href:"/projetos?" + new URLSearchParams({id:row.id}),favorite:false })) ?? [],
    origins:origins.results.flatMap(origin=>{
      const item=map.get(recordKey(origin))?.item;
      return item ? [item] : [];
    }),more:(matches?.results.length ?? 0)>16,
  };
  if (project) {
    const row = await readProject(session,project,"active");
    if (!compatible(row.company ?? "",own.company,own.item.subtype==="Interna")) throw missing();
    const brand = row.company ? "conta:" + row.company : "eba";
    const allowed = await canAccessBrand(session,brand);
    result.taskOptions = { project,title:row.title,team:await projectTeam(session,row),brand:allowed ? brand : "",
      experiment:await canAccessBrand(session,"eba") };
  }
  return result;
}
