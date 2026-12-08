import { z } from "zod";
import { radarCollections } from "../../lib/radar-store";
import { channels, formats } from "../conteudo/model";
import { fingerprint, loadHub } from "../conteudo/server";
import { canAccessBrand, type WorkspaceSession } from "../crm/session";
import { taskKinds } from "../execucao/model";
import { noteDocument } from "../meu-espaco/model";
import { conflict, missing, noteSearchText, SpaceError } from "../meu-espaco/server";
import { recordVisibility, resolveRecords } from "../workspace/records.server";
import { recordKey, type RecordRef } from "../workspace/records";
import { compatible, projectAccess } from "./access";
import { date, id, recordRefSchema, revision, uuid } from "./contract";
import { readProject, projectTeam } from "./server";

const title = z.string().trim().min(1).max(240);
const body = z.string().trim().max(6000);
export const taskPriorities = ["Baixa", "Média", "Alta"] as const;
export const taskFields = z.object({
  description:body, priority:z.enum(taskPriorities),
  checklist:z.array(z.object({id:uuid,text:z.string().trim().min(1).max(240),done:z.boolean()})).max(30),
});
const base = { id:uuid, project:uuid, source:recordRefSchema.optional(), title };
export const actionSchema = z.discriminatedUnion("kind",[
  z.object({...base,kind:z.literal("task"),owner:id,due:date,category:z.enum(taskKinds),
    estimate:z.number().int().min(0).max(100_000).nullable(),...taskFields.shape}),
  z.object({...base,kind:z.literal("note"),summary:z.string().trim().max(1200)}),
  z.object({...base,kind:z.literal("piece"),brief:body.min(1),due:date.refine(Boolean),channel:z.enum(channels),format:z.enum(formats)}),
  z.object({...base,kind:z.literal("plan"),objective:body.min(1),steps:z.array(title).max(40)}),
  z.object({...base,kind:z.literal("experiment"),hypothesis:body.min(1),metric:z.string().trim().min(1).max(500)}),
]);
export const planEditSchema=z.object({id:uuid,project:uuid,revision:revision.min(1),title,objective:body.min(1),steps:z.array(title).max(40)});
type Input = z.infer<typeof actionSchema>;

export async function createProjectAction(session: WorkspaceSession, request: Request, input: Input,
  publish: (req: Request, extra: D1PreparedStatement[]) => Promise<Response>) {
  const { db } = session;
  const project = await readProject(session,input.project,"active");
  const company = project.company ?? "";
  const scope = input.kind==="piece" ? company ? "conta:" + company : "eba" : "";
  const data = await fingerprint(JSON.stringify(input));
  const ref = {kind:input.kind,id:input.id,scope} satisfies RecordRef;
  const prior = () => db.prepare("SELECT author,fingerprint FROM project_action_origins WHERE id=?")
    .bind(input.id).first<{author:string;fingerprint:string}>();
  function replay(row: Awaited<ReturnType<typeof prior>>) {
    if (!row) return false;
    if (row.author===session.id && row.fingerprint===data) return true;
    throw conflict();
  }
  const destination = async () => {
    const saved = (await resolveRecords(session,[ref])).get(recordKey(ref));
    if (!saved) throw missing();
    return saved.item;
  };
  const source = input.source;
  if (source && !(source.kind==="note" || source.kind==="material" || source.kind==="capture" && input.kind==="task")) throw missing();
  if (source) {
    const found=(await resolveRecords(session,[source])).get(recordKey(source));
    if (!found || !compatible(company,found.company)) throw missing();
  }
  if (input.kind==="experiment" && !await canAccessBrand(session,"eba")) throw missing();
  if (replay(await prior())) return destination();
  if (input.kind==="task" && !(await projectTeam(session,project)).some(person=>person.id===input.owner)) {
    throw new SpaceError("Escolha um responsável da equipe com acesso ao projeto.",400);
  }
  const now = new Date().toISOString();
  const access = projectAccess(session,"p","active");
  const sourceScope = source ? await recordVisibility(session,source,company) : {sql:"1=1",args:[]};
  const check = `SELECT p.id FROM projects p WHERE p.id=? AND coalesce(p.company,'')=? AND ${access.sql} AND ${sourceScope.sql}`;
  const reserve = db.prepare(`INSERT INTO project_action_origins(id,project,author,kind,scope,source,source_kind,source_scope,fingerprint)
    VALUES(?,(${check}),?,?,?,?,?,?,?)`)
    .bind(input.id,input.project,company,...access.args,...sourceScope.args,session.id,ref.kind,ref.scope,source?.id ?? "",
      source?.kind ?? "",source?.scope ?? "",data);
  const link = db.prepare(`INSERT INTO project_links(project,kind,scope,target,linked,revision,command) VALUES(?,?,?,?,1,1,?)`)
    .bind(input.project,ref.kind,ref.scope,ref.id,input.id);
  const event = db.prepare(`INSERT INTO project_events(command,project,author,action,detail,target,at) VALUES(?,?,?,?,?,?,?)`)
    .bind(input.id,input.project,session.id,({task:"Tarefa criada",note:"Nota adicionada",piece:"Pauta criada",
      plan:"Plano de ação criado",experiment:"Experimento planejado"})[input.kind],"",JSON.stringify(ref),now);
  const statements: D1PreparedStatement[] = [reserve,link,event];
  try {
    if (input.kind==="piece") {
      const state = await loadHub(session,scope);
      if (!state?.brand.active || state.brand.archivedAt) throw new SpaceError("Ative o espaço editorial da marca para criar uma pauta.",409);
      const headers = new Headers(request.headers);
      headers.delete("content-length");
      headers.set("Content-Type","application/json");
      const response = await publish(new Request(new URL("/api/conteudo",request.url),{ method:"POST",headers,body:JSON.stringify({
        id:input.id,brand:scope,version:state.version,change:{kind:"edition",edition:{
          id:"",reuse:"",title:input.title,brief:input.brief,plan:input.brief,channel:input.channel,format:input.format,
          due:input.due,goal:"Editorial",stage:"Posicionar",owner:session.id,decision:"",radar:"",assets:[],
        }},
      }) }),statements);
      if (!response.ok) {
        const error = await response.json() as {error?: string};
        throw new SpaceError(error.error ?? "Não foi possível criar a pauta.",response.status);
      }
    } else {
      if (input.kind==="task") {
        const sql = company
          ? `INSERT INTO delivery_tasks(id,company,owner,title,kind,status,due,estimate,revision) VALUES(?,?,?,?,?,'A fazer',?,?,1)`
          : `INSERT INTO internal_tasks(id,project,owner,title,kind,status,due,estimate,revision) VALUES(?,?,?,?,?,'A fazer',?,?,1)`;
        statements.push(db.prepare(sql).bind(input.id,company || project.id,input.owner,input.title,input.category,input.due,input.estimate));
        statements.push(db.prepare("INSERT INTO task_details(task,description,priority,checklist) VALUES(?,?,?,?)")
          .bind(input.id,input.description,input.priority,JSON.stringify(input.checklist)));
        if (source?.kind==="capture") {
          statements.push(db.prepare("INSERT INTO space_conversions(capture,kind,target,scope,completed) VALUES(?,'tarefa',?,?,1)")
            .bind(source.id,input.id,company));
        }
      } else if (input.kind==="note") {
        const doc = noteDocument.parse({title:input.title,summary:input.summary,company:company || null,tags:[],attachmentIds:[],
          sections:[{id:crypto.randomUUID(), title:"Conteúdo", blocks:[{id:crypto.randomUUID(),type:"text",text:""}]}]});
        statements.push(db.prepare("INSERT INTO space_notes(id,owner,created,updated,revision) VALUES(?,?,?,?,1)")
          .bind(input.id,session.id,now,now));
        statements.push(db.prepare("INSERT INTO space_note_versions(note,revision,document,search,author,at) VALUES(?,1,?,?,?,?)")
          .bind(input.id,JSON.stringify(doc),noteSearchText(doc),session.id,now));
      } else if (input.kind==="plan") {
        statements.push(db.prepare("INSERT INTO project_plans(id,project,author,title,objective,steps,revision) VALUES(?,?,?,?,?,?,1)")
          .bind(input.id,input.project,session.id,input.title,input.objective,JSON.stringify(input.steps)));
      } else {
        const experiment = radarCollections.tests.parse({ id:input.id,title:input.title,hypothesis:input.hypothesis,
          metric:input.metric,status:"Planejado",result:"" });
        statements.push(db.prepare("INSERT INTO store_entries(collection,id,data,revision) VALUES('tests',?,?,1)")
          .bind(input.id,JSON.stringify(experiment)));
      }
      await db.batch(statements);
    }
  } catch (error) {
    if (replay(await prior())) return destination();
    if (error instanceof SpaceError) throw error;
    if (/constraint|unique/i.test(String(error))) throw conflict();
    throw error;
  }
  return destination();
}

export async function projectPlan(session: WorkspaceSession, id: string, project: string) {
  const row = await readProject(session,project);
  const plan = await session.db.prepare("SELECT id,title,objective,steps,revision FROM project_plans WHERE id=? AND project=?")
    .bind(id,project).first<{id:string;title:string;objective:string;steps:string;revision:number}>();
  if (!plan) throw missing();
  return { ...plan, steps:JSON.parse(plan.steps) as string[], editable:row.status!=="Arquivado" && row.status!=="Rascunho" };
}

export async function editPlan(session: WorkspaceSession,input: z.infer<typeof planEditSchema>) {
  const access = projectAccess(session,"p","active");
  const result = await session.db.prepare(`UPDATE project_plans SET title=?,objective=?,steps=?,revision=revision+1
    WHERE id=? AND project=? AND revision=? AND EXISTS(SELECT 1 FROM projects p WHERE p.id=? AND ${access.sql})`)
    .bind(input.title,input.objective,JSON.stringify(input.steps),input.id,input.project,input.revision,input.project,...access.args).run();
  if (!result.meta.changes) throw conflict();
  return {ok:true};
}
