import { resolveRecord } from "../../workspace/records.server";
import { activeItem, itemArchived } from "../../lixeira/server";
import { z } from "zod";
import { POST as createTask } from "../execucao/route";
import { POST as createStudy } from "../conteudo/biblioteca/route";
import { POST as createEditorial } from "../conteudo/route";
import { fingerprint, loadHub, secureUrl } from "../../conteudo/server";
import { channels, formats } from "../../conteudo/model";
import { canAccessAccount, canAccessBrand, type WorkspaceSession } from "../../crm/session";
import { today } from "../../crm/model";
import { validDate } from "../../carteira/csv";
import { taskKinds } from "../../execucao/model";
import {
  captureInput, captureKinds, companyId, fold, noteHref, uniqueTags, uuid,
  type Capture, type Destination, type DestinationKind, type NoteDocument,
} from "../../meu-espaco/model";
import {
  filesFor, missing, noteSearchText, parseId, readSpaceJson, reply, requireCompany, requireFiles,
  spaceOptions, SpaceError, spaceRequest,
} from "../../meu-espaco/server";

export const dynamic = "force-dynamic";
type Stored = {
  id:string; title:string; body:string; url:string; kind:string; company:string | null; tags:string;
  created:string; archived_at:string | null; attachment_ids:string;
  destinationKind:DestinationKind | null; target:string | null; scope:string | null; completed:number | null;
};
const select = `SELECT c.*,x.kind destinationKind,x.target,x.scope,x.completed FROM space_captures c
  LEFT JOIN space_conversions x ON x.capture=c.id WHERE c.owner=? AND ${activeItem("capture","c.id","c.owner")}`;

function destination(kind: DestinationKind, target: string, scope: string): Destination {
  const content = (view: string) => "/conteudo?" + new URLSearchParams({marca:scope,vista:view,id:target});
  const href = {nota:noteHref(target),tarefa:"/execucao?" + new URLSearchParams({tarefa:target}) + "#tarefa-" + target,
    estudo:content("biblioteca"),pauta:content("editorial")}[kind];
  return {kind,target,scope,href};
}

async function summary(session: WorkspaceSession, row: Stored, includeBody: boolean): Promise<Capture & { pendingKind?: DestinationKind; pendingScope?: string }> {
  const ids = JSON.parse(row.attachment_ids) as string[];
  const {destinationKind: kind, target, scope} = row;
  const allowed = row.company ? await canAccessAccount(session,row.company) : false;
  // A receipt is visible only while the viewer can still open the destination.
  const canOpen = kind === "nota" || (kind === "tarefa"
    ? row.completed && target ? !!await resolveRecord(session,{kind:"task",id:target,scope:""}) : !!scope && await canAccessAccount(session,scope)
    : !!scope && await canAccessBrand(session,scope));
  const open = kind && target && row.completed && canOpen && !(kind === "nota" || kind === "estudo" || kind === "pauta"
    ? await itemArchived(session.db,{kind:kind==="nota"?"note":kind==="estudo"?"material":"piece",target,scope:kind==="nota"?session.id:scope ?? ""})
    : false);
  return {id:row.id,title:row.title,body:includeBody ? row.body : row.body.slice(0,320),
    url:row.url,kind:row.kind ? row.kind as Capture["kind"] : null,company:allowed ? row.company : null,
    tags:JSON.parse(row.tags),created:row.created,archivedAt:row.archived_at,attachments:await filesFor(session.db,ids),
    destination:kind && target && open ? destination(kind,target,scope ?? "") : null,
    destinationUnavailable:!!row.completed && !open,
    ...(kind && !row.completed ? {pendingKind:kind,pendingScope:canOpen ? scope ?? "" : ""} : {}),
  };
}

export async function GET(request: Request) {
  return spaceRequest(request,async (session,query) => {
    const {db,id} = session;
    if (query.has("opcoes")) return reply(await spaceOptions(session));
    if (query.has("id")) {
      const row = await db.prepare(select+" AND c.id=?").bind(id,parseId(query)).first<Stored>();
      if (!row) throw missing();
      return reply(await summary(session,row,true));
    }
    const view = z.enum(["pendentes","organizadas","arquivadas"]).parse(query.get("vista") || "pendentes");
    const order = z.enum(["recentes","antigas"]).parse(query.get("ordem") || "recentes");
    const kind = query.get("tipo") || "";
    if (kind && kind !== "sem-tipo") z.enum(captureKinds).parse(kind);
    const period = z.enum(["todas","hoje","7","30"]).parse(query.get("data") || "todas");
    const from = period === "todas" ? "" : period === "hoje" ? today() + "T03:00:00.000Z"
      : new Date(Date.now() - Number(period)*86_400_000).toISOString();
    const page = z.coerce.number().int().min(1).max(1000).parse(query.get("pagina") || 1);
    const q = fold((query.get("q") || "").trim().slice(0,120));
    const criteria = view === "arquivadas" ? "c.archived_at IS NOT NULL"
      : "c.archived_at IS NULL AND coalesce(x.completed,0)=" + Number(view === "organizadas");
    const base = select+` AND ${criteria} AND instr(c.search,?)>0 AND (?='' OR c.kind=?) AND c.created>=?`;
    const args = [id,q,kind,kind==="sem-tipo" ? "" : kind,from];
    const direction = order === "antigas" ? "ASC" : "DESC";
    const [rows,count,pending] = await Promise.all([
      db.prepare(base+` ORDER BY c.created ${direction},c.id ${direction} LIMIT 25 OFFSET ?`).bind(...args,(page-1)*24).all<Stored>(),
      db.prepare("SELECT count(*) FROM ("+base+")").bind(...args).first<number>("count(*)"),
      db.prepare(`SELECT count(*) n FROM space_captures c WHERE owner=? AND ${activeItem("capture","c.id","c.owner")} AND archived_at IS NULL AND NOT EXISTS(SELECT 1 FROM space_conversions x WHERE x.capture=c.id AND completed=1)`).bind(id).first<number>("n"),
    ]);
    return reply({items:await Promise.all(rows.results.slice(0,24).map(row=>summary(session,row,false))),
      total:count ?? 0,pending:pending ?? 0,next:rows.results.length>24});
  });
}

const commands = z.discriminatedUnion("action",[
  z.object({action:z.literal("archive"),id:uuid,archived:z.boolean()}),
  z.object({action:z.literal("convert"),id:uuid,kind:z.literal("nota")}),
  z.object({action:z.literal("task"),id:uuid,company:companyId,due:z.string().refine(validDate),title:z.string().trim().min(1).max(240),
    kind:z.enum(taskKinds),estimate:z.number().int().min(0).max(100000).nullable()}),
  z.object({action:z.literal("study"),id:uuid,brand:companyId,title:z.string().trim().min(1).max(240),body:z.string().max(12000)}),
  z.object({action:z.literal("editorial"),id:uuid,brand:companyId,title:z.string().trim().min(1).max(240),
    body:z.string().trim().min(1).max(6000),due:z.string().refine(validDate),channel:z.enum(channels),format:z.enum(formats)}),
]);

export async function POST(request: Request) {
  return spaceRequest(request,async session => {
    const {db,id:owner} = session;
    const raw = await readSpaceJson(request);
    if (!(raw && typeof raw === "object" && "action" in raw)) {
      const input = captureInput.parse(raw);
      const tags = uniqueTags(input.tags);
      const hash = await fingerprint(JSON.stringify({...input,tags}));
      const prior = () => db.prepare("SELECT fingerprint FROM space_captures WHERE id=? AND owner=?")
        .bind(input.id,owner).first<string>("fingerprint");
      const existing = await prior();
      if (existing === hash) return reply({id:input.id});
      if (existing) throw new SpaceError("Esta captura já foi guardada com outro conteúdo.",409);
      await requireCompany(session,input.company);
      await requireFiles(session,input.attachmentIds);
      const files = await filesFor(db,input.attachmentIds);
      const title = (input.body.split("\n").find(line=>line.trim()) || input.url || files[0]?.name || "Captura").trim().slice(0,240);
      const search = fold([input.body,input.url,...tags,...files.map(f=>f.name)].join(" "));
      const inserted = await db.prepare(`INSERT INTO space_captures(id,owner,title,body,url,kind,company,tags,attachment_ids,search,fingerprint,created)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).bind(input.id,owner,title,input.body,input.url,input.kind ?? "",
          input.company,JSON.stringify(tags),JSON.stringify(input.attachmentIds),search,hash,new Date().toISOString()).run();
      if (inserted.meta.changes || await prior() === hash) return reply({id:input.id},inserted.meta.changes ? 201 : 200);
      throw new SpaceError("Esta captura já foi guardada com outro conteúdo.",409);
    }
    const command = commands.parse(raw);
    const row = await db.prepare(select+" AND c.id=?").bind(owner,command.id).first<Stored>();
    if (!row) throw missing();
    if (command.action === "archive") {
      await db.prepare("UPDATE space_captures SET archived_at=? WHERE id=? AND owner=?")
        .bind(command.archived ? new Date().toISOString() : null,row.id,owner).run();
      return reply({ok:true});
    }
    const kind = {convert:"nota",task:"tarefa",study:"estudo",editorial:"pauta"}[command.action] as DestinationKind;
    const scope = command.action === "task" ? command.company : command.action === "convert" ? "" : command.brand;
    if (command.action === "task") await requireCompany(session,scope);
    if ("brand" in command && !(await spaceOptions(session)).brands.some(brand=>brand.id===scope)) throw missing();
    if (row.destinationKind && (row.destinationKind !== kind || row.scope !== scope))
      throw new SpaceError("Use o destino já escolhido para retomar esta organização.",409);
    if (row.completed && row.target) return reply(destination(kind,row.target,scope));
    if (row.archived_at) throw new SpaceError("Restaure a captura antes de organizar.",409);
    const candidate = row.target || crypto.randomUUID();

    if (command.action === "convert") {
      const now = new Date().toISOString();
      const company = row.company && await canAccessAccount(session,row.company) ? row.company : null;
      const doc: NoteDocument = {title:row.title,summary:"",company,tags:JSON.parse(row.tags),attachmentIds:JSON.parse(row.attachment_ids),sections:[{
        id:row.id,title:"",blocks:[
          ...(row.body ? [{id:crypto.randomUUID(),type:"text" as const,text:row.body}] : []),
          ...(row.url ? [{id:crypto.randomUUID(),type:"external" as const,label:"Fonte da captura",url:row.url}] : []),
        ],
      }]};
      await db.batch([
        db.prepare(`INSERT INTO space_conversions(capture,kind,target,scope,completed)
          SELECT id,'nota',?,'',1 FROM space_captures WHERE id=? AND owner=? AND archived_at IS NULL AND ${activeItem("capture","space_captures.id","space_captures.owner")}
          ON CONFLICT(capture) DO NOTHING`).bind(candidate,row.id,owner),
        db.prepare(`INSERT INTO space_notes(id,owner,capture,created,updated,revision)
          SELECT target,?,capture,?,?,1 FROM space_conversions WHERE capture=? AND kind='nota'
          ON CONFLICT(id) DO NOTHING`).bind(owner,now,now,row.id),
        db.prepare(`INSERT INTO space_note_versions(note,revision,document,search,author,at)
          SELECT n.id,1,?,?,?,? FROM space_notes n JOIN space_conversions x ON x.target=n.id
          WHERE x.capture=? AND x.kind='nota' AND n.capture=x.capture AND n.owner=? ON CONFLICT(note,revision) DO NOTHING`)
          .bind(JSON.stringify(doc),noteSearchText(doc),owner,now,row.id,owner),
      ]);
      const target = await db.prepare(`SELECT n.id FROM space_notes n JOIN space_conversions x ON x.target=n.id
        WHERE x.capture=? AND x.kind='nota' AND n.capture=x.capture AND n.owner=?`).bind(row.id,owner).first<string>("id");
      if (!target) throw new SpaceError("A captura mudou durante a organização. Reabra o item.",409);
      return reply(destination(kind,target,scope),201);
    }

    const hub = command.action === "editorial" ? await loadHub(session,scope) : null;
    if (command.action === "editorial" && !hub) throw missing();
    await db.prepare(`INSERT INTO space_conversions(capture,kind,target,scope)
      SELECT id,?,?,?
      FROM space_captures WHERE id=? AND owner=? AND archived_at IS NULL AND ${activeItem("capture","space_captures.id","space_captures.owner")} ON CONFLICT(capture) DO NOTHING`)
      .bind(kind,candidate,scope,row.id,owner).run();
    const reserved = await db.prepare("SELECT kind,target,scope FROM space_conversions WHERE capture=?").bind(row.id)
      .first<Pick<Destination,"kind"|"target"|"scope">>();
    if (reserved?.kind !== kind || reserved.scope !== scope)
      throw new SpaceError("A captura mudou durante a organização. Reabra o item.",409);

    const target = reserved.target;
    let saved = await destinationExists(session,kind,target,scope);
    if (!saved) {
      const subrequest = (pathname: string, body: unknown) => {
        const headers = new Headers(request.headers);
        headers.delete("content-length");
        headers.set("content-type","application/json");
        return new Request(new URL(pathname,request.url), {method:"POST",headers,body:JSON.stringify(body)});
      };
      const result = command.action === "task"
        ? await createTask(subrequest("/api/execucao", {...command,action:"create",id:target,owner}))
        : command.action === "study"
          ? await createStudy(subrequest("/api/conteudo/biblioteca?"+new URLSearchParams({marca:scope}),
            {id:target,version:0,title:command.title,kind:"Estudo",profile:"",byline:"",note:command.body,url:secureUrl(row.url) ? row.url : ""}))
          : await createEditorial(subrequest("/api/conteudo",{id:target,brand:scope,version:hub?.version,change:{kind:"edition",edition:{
            id:"",reuse:"",title:command.title,brief:command.body,plan:command.body,channel:command.channel,format:command.format,
            due:command.due,goal:"Editorial",stage:"Posicionar",owner,decision:"",radar:"",assets:[],
          }}}));
      saved = await destinationExists(session,kind,target,scope);
      if (!saved) {
        if (!result.ok) return result;
        throw new SpaceError("Confirme o estado do destino tentando novamente.",503);
      }
    }
    await db.prepare("UPDATE space_conversions SET completed=1 WHERE capture=? AND kind=? AND target=? AND scope=?")
      .bind(row.id,kind,target,scope).run();
    return reply(destination(kind,target,scope),201);
  });
}

async function destinationExists(session: WorkspaceSession, kind: DestinationKind, target: string, scope: string) {
  const {db,id} = session;
  if (kind === "tarefa") {
    const record = scope ? await db.prepare("SELECT 1 FROM delivery_tasks WHERE id=? AND company=? AND owner=?")
      .bind(target,scope,id).first() : null;
    return record || resolveRecord(session,{kind:"task",id:target,scope:""});
  }
  if (kind === "estudo") return db.prepare("SELECT 1 FROM creative_materials WHERE id=? AND brand=? AND version=1 AND author=? AND kind='Estudo'").bind(target,scope,id).first();
  return db.prepare(`SELECT 1 FROM hub_entries e JOIN hub_commands c ON c.version=e.version
    WHERE e.id=? AND e.brand=? AND e.kind='piece' AND c.id=? AND c.author=?`).bind(target,scope,target,id).first();
}
