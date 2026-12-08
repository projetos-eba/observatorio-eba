import { accountScope, getCrmMember, type WorkspaceSession } from "../../../crm/session";
import { businessDay, offsetDay, today } from "../../../crm/model";
import { crmDay, crmId } from "../../../crm/p06-model";
import {
  commandSchema, filters, programSchema, type ReactivationCommand,
  type ReactivationDraft, type ReactivationProfile, type ReactivationRow, type ReactivationRun,
} from "../../../crm/p07-model";
import { folded } from "../../../../lib/sql-search";
import { normalize as foldedQuery } from "../../../crm/model";
import { fingerprint } from "../../../conteudo/server";
import { activeClient } from "../../../lixeira/server";
import { readProject } from "../../../projetos/server";
import { projectAccess } from "../../../projetos/access";

const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const error = (message: string, status = 400) => reply({ error: message }, status);
const unavailable = () => error("Registro indisponível.", 404);
const conflict = () => error("O registro mudou ou já tem uma sequência em andamento. Atualize e revise os dados.", 409);

type DbRun = Omit<ReactivationRun, "program"> & { program: string };
type DbProfile = Omit<ReactivationProfile, "channels"> & { channels: string };
type DbRow = Omit<ReactivationRow, "eligible"> & { eligible: number };
const runFields = `r.*,m.name ownerName,o.due,l.deal`;
const runJoins = `JOIN crm_members m ON m.id=r.owner
  LEFT JOIN crm_reactivation_occurrences o ON o.run=r.id AND o.step=r.step AND o.status='pending'
  LEFT JOIN crm_reactivation_links l ON l.run=r.id`;
const contactAvailable = (channel: string, contact = "c") => `CASE ${channel}
  WHEN 'E-mail' THEN ${contact}.email<>''
  WHEN 'WhatsApp' THEN ${contact}.phone<>''
  WHEN 'Ligação' THEN ${contact}.phone<>''
  WHEN 'Reunião' THEN (${contact}.phone<>'' OR ${contact}.email<>'')
  ELSE 0 END`;
const approvedProgram = (program: string) => `NOT EXISTS (
  SELECT 1 FROM json_each(${program},'$.steps') AS step
  WHERE NOT EXISTS (SELECT 1 FROM json_each(p.channels) allowed WHERE allowed.value=json_extract(step.value,'$.channel'))
     OR NOT (${contactAvailable("json_extract(step.value,'$.channel')")})
)`;

function candidates(ctx: WorkspaceSession, company?: string) {
  const scope = accountScope(ctx, "a.company");
  return {
    sql: `WITH prior AS (
      SELECT a.company,b.name,w.id previousDeal,coalesce(nullif(trim(w.service),''),nullif(trim(h.scope),''),'Serviço anterior sem registro') service,w.updated wonAt,coalesce(w.once,w.monthly) historicalValue,
        (SELECT max(day) FROM (
          SELECT substr(x.at,1,10) day FROM crm_activities x JOIN crm_deals d ON d.id=x.deal
            WHERE d.company=a.company AND x.kind IN ('Ligação','WhatsApp','E-mail','Reunião')
          UNION ALL
          SELECT json_extract(e.document,'$.happened') day FROM crm_reactivation_events e
            WHERE e.company=a.company AND e.kind='Contato registrado'
        )) lastContact
      FROM crm_accounts a JOIN crm_companies b ON b.id=a.company
      JOIN crm_deals w ON w.id=(SELECT d.id FROM crm_deals d WHERE d.company=a.company AND d.status='Ganho'
        ORDER BY d.updated DESC,d.id DESC LIMIT 1)
      LEFT JOIN crm_handoffs h ON h.deal=w.id
      WHERE ${scope.sql} AND ${activeClient("a.company")} ${company ? "AND a.company=?" : ""}
    ), facts AS (
      SELECT b.company id,b.name,b.previousDeal,b.service,b.lastContact,b.historicalValue,
        p.reason,p.priority,r.id run,r.status,o.due,m.name ownerName,r.owner,
        CASE WHEN p.previousDeal=b.previousDeal AND p.ended>=substr(b.wonAt,1,10) AND p.permission='authorized'
            AND EXISTS(SELECT 1 FROM json_each(p.channels) j WHERE ${contactAvailable("j.value")}) THEN 1 ELSE 0 END eligible,
        CASE WHEN p.previousDeal=b.previousDeal AND p.permission='declined' THEN 1 ELSE 0 END optedOut
      FROM prior b LEFT JOIN crm_reactivation_profiles p ON p.company=b.company
      LEFT JOIN crm_contacts c ON c.id=p.contact
      LEFT JOIN crm_reactivation_runs r ON r.id=(SELECT x.id FROM crm_reactivation_runs x WHERE x.company=b.company
        ORDER BY (x.status IN ('active','paused')) DESC,x.updated DESC,x.id DESC LIMIT 1)
      LEFT JOIN crm_reactivation_occurrences o ON o.run=r.id AND o.step=r.step AND o.status='pending'
      LEFT JOIN crm_members m ON m.id=r.owner
    ), rows AS (
      SELECT *, CASE WHEN optedOut THEN 'closed' WHEN status IN ('active','paused') THEN 'running'
        WHEN status='interested' THEN 'recovered' WHEN status IS NOT NULL THEN 'closed'
        WHEN eligible THEN 'ready' ELSE 'review' END bucket FROM facts
    )`,
    args: company ? [...scope.args, company] : scope.args,
  };
}
const rowView = (row: DbRow): ReactivationRow => ({ ...row, eligible: !!row.eligible });

async function readRun(ctx: WorkspaceSession, id: string) {
  const scope = accountScope(ctx, "r.company");
  const row = await ctx.db.prepare(`SELECT ${runFields} FROM crm_reactivation_runs r ${runJoins}
    WHERE r.id=? AND ${scope.sql} AND ${activeClient("r.company")}`).bind(id,...scope.args).first<DbRun>();
  return row && { ...row, program: programSchema.parse(JSON.parse(row.program)) };
}

async function detail(ctx: WorkspaceSession, company: string, requestedRun: string | null) {
  const base = candidates(ctx, company);
  const row = await ctx.db.prepare(base.sql + " SELECT * FROM rows").bind(...base.args).first<DbRow>();
  if (!row) return unavailable();
  const run = requestedRun || row.run;
  const selected = run ? await readRun(ctx, run) : null;
  if (run && selected?.company !== company) return unavailable();
  const projectScope = projectAccess(ctx, "p", "active");
  const [profile, contacts, history, deals, projects] = await ctx.db.batch<Record<string, unknown>>([
    ctx.db.prepare("SELECT * FROM crm_reactivation_profiles WHERE company=?").bind(company),
    ctx.db.prepare(`SELECT c.id,c.name,c.email<>'' email,c.phone<>'' phone FROM crm_contacts c WHERE
      EXISTS (SELECT 1 FROM crm_deals d WHERE d.company=? AND
        (d.contact=c.id OR EXISTS(SELECT 1 FROM crm_people j WHERE j.deal=d.id AND j.contact=c.id))) ORDER BY c.name,c.id`).bind(company),
    ctx.db.prepare(`SELECT e.id,m.name author,e.at,e.kind,e.document FROM crm_reactivation_events e
      JOIN crm_members m ON m.id=e.author WHERE e.company=? AND (e.run IS NULL OR e.run=?) ORDER BY e.at DESC,e.id DESC LIMIT 80`).bind(company, run),
    ctx.db.prepare(`SELECT d.id,coalesce(json_extract(o.document,'$.title'),nullif(d.service,''),'Oportunidade') name
      FROM crm_deals d LEFT JOIN crm_opportunity_details o ON o.deal=d.id
      WHERE d.company=? AND d.status='Aberto' ORDER BY d.updated DESC,d.id LIMIT 25`).bind(company),
    ctx.db.prepare(`SELECT p.id,p.title name FROM projects p WHERE p.company=?
      AND ${projectScope.sql} ORDER BY p.title LIMIT 25`).bind(company,...projectScope.args),
  ]);
  const saved = profile.results[0] as DbProfile | undefined;
  const visibleProjects = new Set(projects.results.map((p) => p.id));
  return reply({ row: rowView(row), profile: saved ? { ...saved, channels: JSON.parse(saved.channels) } : null, run: selected,
    canManage: ctx.admin || !selected || selected.owner === ctx.id,
    contacts: contacts.results.map((p) => ({ ...p, email: !!p.email, phone: !!p.phone })),
    events: history.results.map(({ document, ...e }) => {
      const data = JSON.parse(String(document));
      return { ...e, note: data.note ?? "", outcome: data.outcome, happened: data.happened,
        channel: data.channel, next: data.next, due: data.due, project: visibleProjects.has(data.project) ? data.project : undefined };
    }),
    opportunities: deals.results, projects: projects.results,
  });
}

export async function GET(req: Request) {
  try {
    const ctx = await getCrmMember();
    if (!ctx) return error("Entre para acessar a reativação.", 401);
    const q = new URL(req.url).searchParams;
    const company = q.get("conta");
    const run = q.get("sequencia");
    if (company) return await detail(ctx, company.slice(0,240), run);
    if (run) {
      const item = await readRun(ctx, run);
      return item ? await detail(ctx, item.company, run) : unavailable();
    }
    if (q.has("oportunidade")) {
      const scope = accountScope(ctx, "r.company");
      const items = await ctx.db.prepare(`SELECT r.id,r.company,b.name,r.updated
        FROM crm_reactivation_links l JOIN crm_reactivation_runs r ON r.id=l.run
        JOIN crm_companies b ON b.id=r.company WHERE l.deal=? AND ${scope.sql}
        AND ${activeClient("r.company")} ORDER BY r.updated DESC,r.id`)
        .bind(q.get("oportunidade"),...scope.args).all();
      return reply({ items:items.results });
    }
    if (q.has("dia")) {
      const day = crmDay.safeParse(q.get("dia"));
      if (!day.success) return error("Confira o dia da agenda.");
      const scope = accountScope(ctx, "r.company");
      const common = `${scope.sql} AND ${activeClient("r.company")} ${q.get("minha") === "1" ? "AND r.owner=?" : ""}`;
      const args = [...scope.args,...(q.get("minha") === "1" ? [ctx.id] : [])];
      const items = await ctx.db.prepare(`SELECT r.id AS id,r.company,b.name,o.due AS due,
        json_extract(r.program,'$.steps['||r.step||'].label') title,
        json_extract(r.program,'$.steps['||r.step||'].channel') channel,'sequence' kind
        FROM crm_reactivation_runs r JOIN crm_reactivation_occurrences o ON o.run=r.id AND o.step=r.step
        JOIN crm_reactivation_profiles p ON p.company=r.company AND p.contact=r.contact
        JOIN crm_contacts c ON c.id=r.contact JOIN crm_companies b ON b.id=r.company
        WHERE r.status='active' AND o.status='pending' AND o.due<=? AND p.permission='authorized'
        AND ${approvedProgram("r.program")} AND ${common}
        UNION ALL
        SELECT r.id,r.company,b.name,json_extract(e.document,'$.due'),json_extract(e.document,'$.next'),'Retorno combinado','manual'
        FROM crm_reactivation_runs r JOIN crm_companies b ON b.id=r.company
        JOIN crm_reactivation_events e ON e.run=r.id AND e.kind='Contato registrado'
        JOIN crm_reactivation_profiles p ON p.company=r.company AND p.contact=r.contact
        WHERE r.status IN ('replied','interested') AND p.permission='authorized'
          AND json_extract(e.document,'$.outcome') IN ('Resposta recebida','Interesse recuperado')
          AND json_extract(e.document,'$.due') BETWEEN '0001-01-01' AND ?
          AND NOT EXISTS(SELECT 1 FROM crm_reactivation_events f WHERE f.run=r.id AND f.kind='Retorno combinado concluído')
          AND ${common}
        ORDER BY due,id`)
        .bind(day.data,...args,day.data,...args).all();
      return reply({ items: items.results });
    }

    const base = candidates(ctx);
    if (q.has("rascunho")) {
      const id = crmId.safeParse(q.get("rascunho"));
      if (!id.success) return unavailable();
      const saved = await ctx.db.prepare("SELECT revision,document FROM crm_reactivation_drafts WHERE id=? AND owner=?")
        .bind(id.data,ctx.id).first<{ revision: number; document: string }>();
      if (!saved) return unavailable();
      const draft = JSON.parse(saved.document) as ReactivationDraft;
      const visible = await ctx.db.prepare(base.sql + " SELECT id FROM rows WHERE id IN (SELECT value FROM json_each(?))")
        .bind(...base.args, JSON.stringify(draft.companies)).all<{ id: string }>();
      return reply({ id: id.data, revision: saved.revision, draft: { ...draft, companies: visible.results.map((r) => r.id) } });
    }
    const bucket = q.get("grupo") ?? "ready";
    const page = Number(q.get("pagina") || 1);
    if (!filters.some((item) => item === bucket) || !Number.isInteger(page) || page < 1 || page > 1000) return error("Confira os filtros.");
    const search = foldedQuery(q.get("busca")?.slice(0,100) ?? "");
    const where = ` WHERE bucket=? AND (?='' OR instr(${folded("name||' '||service")},?)>0)
      AND (?='' OR priority=?) AND (?='' OR reason=?) AND (?='' OR owner=?)`;
    const priority = q.get("prioridade") || "", reason = q.get("motivo") || "", owner = q.get("responsavel") || "";
    const [rows, counts, drafts] = await ctx.db.batch([
      ctx.db.prepare(base.sql + " SELECT * FROM rows" + where + `
        ORDER BY CASE priority WHEN 'Alta' THEN 0 WHEN 'Média' THEN 1 ELSE 2 END,lastContact IS NULL,lastContact,name,id
        LIMIT 26 OFFSET ?`).bind(...base.args,bucket,search,search,priority,priority,reason,reason,owner,owner,(page-1)*25),
      ctx.db.prepare(base.sql + ` SELECT bucket,count(*) total,
        sum(CASE WHEN priority='Alta' AND eligible THEN 1 ELSE 0 END) high FROM rows GROUP BY bucket`).bind(...base.args),
      ctx.db.prepare(`SELECT d.id,json_extract(d.document,'$.program.title') title
        FROM crm_reactivation_drafts d WHERE d.owner=? AND
        (json_array_length(d.document,'$.companies')=0 OR EXISTS (
          SELECT 1 FROM json_each(d.document,'$.companies') c WHERE NOT EXISTS (
            SELECT 1 FROM crm_reactivation_runs r WHERE r.id=d.id||':'||c.value)))
        ORDER BY d.rowid DESC LIMIT 30`).bind(ctx.id),
    ]);
    return reply({ rows: rows.results.slice(0,25).map((row) => rowView(row as DbRow)), counts: counts.results, drafts: drafts.results, next: rows.results.length>25 });
  } catch {
    return error("Não foi possível carregar a reativação.", 503);
  }
}

const eventSql = `INSERT INTO crm_reactivation_events(id,company,run,author,at,kind,document,fingerprint)
  SELECT ?,?,?,?,?,?,?,? WHERE changes()=1`;
const eventGate = "EXISTS(SELECT 1 FROM crm_reactivation_events WHERE id=?)";

async function saveProfile(ctx: WorkspaceSession, command: Extract<ReactivationCommand,{ action: "profile" }>, hash: string) {
  const { profile: p, revision, request } = command;
  const base = candidates(ctx, p.company);
  const now = new Date().toISOString();
  const existing = await ctx.db.prepare(`SELECT owner FROM crm_reactivation_runs WHERE company=? AND status IN ('active','paused')`).bind(p.company).first<{ owner: string }>();
  if (existing && existing.owner !== ctx.id && !ctx.admin) return unavailable();
  const prior = await ctx.db.prepare(base.sql + ` SELECT r.*,(
    SELECT substr(d.updated,1,10) FROM crm_deals d WHERE d.id=r.previousDeal
  ) wonDay FROM rows r WHERE previousDeal=?`).bind(...base.args,p.previousDeal).first<{ wonDay: string }>();
  if (!prior) return unavailable();
  if (p.ended > today() || p.ended < prior.wonDay) return error("Informe o encerramento entre a venda anterior e hoje.");
  const contact = await ctx.db.prepare(`SELECT c.* FROM crm_contacts c WHERE c.id=? AND EXISTS(
    SELECT 1 FROM crm_deals d WHERE d.company=? AND (d.contact=c.id OR
      EXISTS(SELECT 1 FROM crm_people j WHERE j.deal=d.id AND j.contact=c.id)))`).bind(p.contact,p.company).first<{email: string; phone: string}>();
  if (!contact) return error("Escolha um contato vinculado à conta.");
  const selected = p.permission === "authorized" ? [...new Set(p.channels)] : [];
  if (p.permission === "authorized" && (!selected.length || selected.some((channel) =>
    !(channel === "E-mail" ? contact.email : channel === "Reunião" ? contact.phone || contact.email : contact.phone))))
    return error("Confirme pelo menos um canal autorizado com dados de contato disponíveis.");
  const ineligible = `NOT EXISTS(SELECT 1 FROM crm_reactivation_profiles p JOIN crm_contacts c ON c.id=p.contact
    WHERE p.company=crm_reactivation_runs.company AND p.contact=crm_reactivation_runs.contact
      AND p.permission='authorized' AND ${approvedProgram("crm_reactivation_runs.program")})`;
  const args = [p.company,p.previousDeal,p.contact,p.ended,p.reason,p.priority,JSON.stringify(selected),p.permission,p.evidence,ctx.id,now];
  const scope = accountScope(ctx, "a.company");
  const [change] = await ctx.db.batch([
    ctx.db.prepare(`INSERT INTO crm_reactivation_profiles(company,previousDeal,contact,ended,reason,priority,channels,permission,evidence,author,updated,revision)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,1 FROM crm_accounts a WHERE a.company=? AND ${scope.sql} AND ${activeClient("a.company")}
      AND (?=0 OR EXISTS(SELECT 1 FROM crm_reactivation_profiles e WHERE e.company=a.company))
      AND (? OR NOT EXISTS(SELECT 1 FROM crm_reactivation_runs r WHERE r.company=a.company AND r.status IN ('active','paused') AND r.owner<>?))
      ON CONFLICT(company) DO UPDATE SET previousDeal=excluded.previousDeal,contact=excluded.contact,ended=excluded.ended,
      reason=excluded.reason,priority=excluded.priority,channels=excluded.channels,permission=excluded.permission,evidence=excluded.evidence,
      author=excluded.author,updated=excluded.updated,revision=crm_reactivation_profiles.revision+1 WHERE crm_reactivation_profiles.revision=?`)
      .bind(...args,p.company,...scope.args,revision,Number(ctx.admin),ctx.id,revision),
    ctx.db.prepare(eventSql).bind(request,p.company,null,ctx.id,now,"Elegibilidade revisada",JSON.stringify({ note: p.evidence, outcome: p.permission==="declined"?"Desinteresse ou revogação":p.permission==="unknown"?"Autorização sem comprovação":"Autorização confirmada" }),hash),
    ctx.db.prepare(`UPDATE crm_reactivation_runs SET status='canceled',updated=?,revision=revision+1
      WHERE company=? AND status IN ('active','paused') AND ${ineligible} AND ${eventGate}`).bind(now,p.company,request),
    ctx.db.prepare(`UPDATE crm_reactivation_occurrences SET status='canceled' WHERE status='pending' AND
      run IN (SELECT id FROM crm_reactivation_runs WHERE company=? AND status='canceled') AND ${eventGate}`).bind(p.company,request),
  ]);
  return change.meta.changes ? reply({ revision: revision+1 }) : conflict();
}

async function start(ctx: WorkspaceSession, draftId: string, revision: number) {
  const saved = await ctx.db.prepare("SELECT document FROM crm_reactivation_drafts WHERE id=? AND owner=? AND revision=?")
    .bind(draftId,ctx.id,revision).first<{ document: string }>();
  if (!saved) return conflict();
  const draft = JSON.parse(saved.document) as ReactivationDraft;
  const parsed = programSchema.safeParse(draft.program);
  if (!parsed.success || !draft.companies.length) return error("Revise as etapas e selecione pelo menos uma conta.");
  const program = parsed.data;
  const now = new Date().toISOString();
  const results = [];
  for (const company of [...new Set(draft.companies)]) {
    const scope = accountScope(ctx, "p.company");
    const ownerScope = accountScope({ ...ctx, id: program.owner, admin: false }, "p.company");
    const id = draftId+":"+company;
    const prior = await readRun(ctx,id);
    if (prior) { results.push({ company, id }); continue; }
    if (program.firstDay < today() || (!ctx.admin && program.owner!==ctx.id)) {
      results.push({ company, error: "Confira a data e o responsável da sequência." });
      continue;
    }
    const encoded = JSON.stringify(program);
    const [inserted] = await ctx.db.batch([
      ctx.db.prepare(`INSERT INTO crm_reactivation_runs(id,company,contact,owner,program,status,step,revision,started,updated)
        SELECT ?,p.company,p.contact,?,?, 'active',0,1,?,?
        FROM crm_reactivation_profiles p JOIN crm_contacts c ON c.id=p.contact
        WHERE p.company=? AND p.permission='authorized' AND ${activeClient("p.company")} AND ${scope.sql}
        AND (${ownerScope.sql} OR EXISTS(SELECT 1 FROM workspace_permissions w WHERE w.member=? AND w.scope='admin' AND w.target='') OR (? AND ?=?))
        AND p.previousDeal=(SELECT d.id FROM crm_deals d WHERE d.company=p.company AND d.status='Ganho'
          ORDER BY d.updated DESC,d.id DESC LIMIT 1)
        AND EXISTS(SELECT 1 FROM crm_reactivation_drafts d WHERE d.id=? AND d.owner=? AND d.revision=?)
        AND ${approvedProgram("?")} ON CONFLICT DO NOTHING`)
        .bind(id,program.owner,encoded,now,now,company,...scope.args,...ownerScope.args,program.owner,Number(ctx.admin),program.owner,ctx.id,draftId,ctx.id,revision,encoded),
      ctx.db.prepare(eventSql).bind("start:"+id,company,id,ctx.id,now,"Sequência iniciada",JSON.stringify({ note:program.title }),draftId),
      ctx.db.prepare(`INSERT INTO crm_reactivation_occurrences(run,step,due,status)
        SELECT ?,0,?,'pending' WHERE changes()=1`).bind(id,program.firstDay),
    ]);
    if (inserted.meta.changes || await readRun(ctx,id)) results.push({ company,id });
    else results.push({ company,error:"Conta indisponível, com sequência em curso ou sem autorização para todos os canais." });
  }
  return reply({ results });
}

async function mutateRun(ctx: WorkspaceSession, command: Exclude<ReactivationCommand,{action:"profile"|"draft"|"start"}>, hash: string) {
  const run = await readRun(ctx,command.run);
  if (!run || (!ctx.admin && run.owner !== ctx.id)) return unavailable();
  if (run.revision !== command.revision) return conflict();
  const now = new Date().toISOString();
  const { request, action } = command;
  const profile = await ctx.db.prepare("SELECT * FROM crm_reactivation_profiles WHERE company=?").bind(run.company).first<DbProfile>();
  if (!profile) return unavailable();
  const current = run.program.steps[run.step];
  const following = run.program.steps[run.step+1];
  let status = run.status;
  let kind: string;
  let document = {};
  const after: D1PreparedStatement[] = [];
  const pending = (state: string) => ctx.db.prepare(`UPDATE crm_reactivation_occurrences SET status=? WHERE run=? AND step=? AND status='pending' AND ${eventGate}`)
    .bind(state,run.id,run.step,request);
  let advance = 0;
  let requireAuthorization = false;

  switch (action) {
    case "pause":
      if (status !== "active") return conflict();
      status = "paused"; kind = "Sequência pausada";
      break;
    case "resume":
      if (status !== "paused" || !run.due || command.due < today()) return error("Escolha uma data vigente para retomar.");
      status = "active"; kind = "Sequência retomada"; requireAuthorization = true;
      document = { due: command.due };
      after.push(ctx.db.prepare(`UPDATE crm_reactivation_occurrences SET due=? WHERE run=? AND step=? AND status='pending' AND ${eventGate}`)
        .bind(command.due,run.id,run.step,request));
      break;
    case "complete":
    case "cancel":
      if (status !== "active" && status !== "paused") return conflict();
      status = action === "complete" ? "completed" : "canceled";
      kind = action === "complete" ? "Sequência concluída" : "Sequência cancelada";
      after.push(pending("canceled"));
      break;
    case "contact": {
      const { channel, happened, note, outcome, next, due, project } = command;
      if ((status !== "active" && !(status === "paused" && outcome !== "Sem resposta")) || command.step !== run.step || !run.due) return conflict();
      if (happened > today() || happened < businessDay(new Date(run.started)))
        return error("Informe uma data entre o início da sequência e hoje.");
      if ((next && !due) || (due && (!next || due < today())) || (outcome !== "Resposta recebida" && outcome !== "Interesse recuperado" && (next || due)))
        return error("Confira a próxima ação e a data do retorno.");
      if (outcome === "Sem resposta" && channel !== current.channel) return error("Registre a tentativa pelo canal desta etapa.");
      // An incoming response or refusal must be recordable even through a different channel.
      requireAuthorization = outcome === "Sem resposta";
      if (project && (await readProject(ctx,project,"active").catch(() => null))?.company !== run.company)
        return error("Escolha um projeto ativo da conta.");
      document = { channel,happened,note,outcome,next,due,project };
      kind = "Contato registrado";
      after.push(pending("done"));
      if (outcome === "Sem resposta" && following) {
        advance = 1;
        after.push(ctx.db.prepare(`INSERT INTO crm_reactivation_occurrences(run,step,due,status)
          SELECT ?,?,?,'pending' WHERE ${eventGate}`).bind(run.id,run.step+1,offsetDay(happened,following.days),request));
      } else if (outcome === "Sem resposta") status = "completed";
      else if (outcome === "Resposta recebida") status = "replied";
      else if (outcome === "Interesse recuperado") status = "interested";
      else {
        status = "declined";
        after.push(ctx.db.prepare(`UPDATE crm_reactivation_profiles SET permission='declined',channels='[]',evidence=?,author=?,updated=?,revision=revision+1
          WHERE company=? AND ${eventGate}`).bind(note,ctx.id,now,run.company,request));
      }
      break;
    }
    case "acknowledge":
      if (status !== "interested" && status !== "replied") return conflict();
      kind = "Retorno combinado concluído";
      break;
    case "link": {
      if (status !== "interested") return conflict();
      if (run.deal) return run.deal === command.deal ? reply({ deal:run.deal }) : conflict();
      kind = "Oportunidade vinculada";
      after.push(ctx.db.prepare(`INSERT INTO crm_reactivation_links(run,deal,author,at)
        SELECT ?,id,?,? FROM crm_deals WHERE id=? AND company=? AND status='Aberto' AND ${eventGate}`)
        .bind(run.id,ctx.id,now,command.deal,run.company,request));
      break;
    }
  }
  const scope = accountScope(ctx,"crm_reactivation_runs.company");
  const authorization = requireAuthorization ? `AND EXISTS(SELECT 1 FROM crm_reactivation_profiles p JOIN crm_contacts c ON c.id=p.contact
    WHERE p.company=crm_reactivation_runs.company AND p.contact=crm_reactivation_runs.contact AND p.permission='authorized'
    AND ${approvedProgram("crm_reactivation_runs.program")})` : "";
  const link = action === "link" ? `AND NOT EXISTS(SELECT 1 FROM crm_reactivation_links l WHERE l.run=crm_reactivation_runs.id)
    AND EXISTS(SELECT 1 FROM crm_deals d WHERE d.id=? AND d.company=crm_reactivation_runs.company AND d.status='Aberto')` : "";
  const manual = action==="acknowledge" ? `AND NOT EXISTS(SELECT 1 FROM crm_reactivation_events f WHERE f.run=crm_reactivation_runs.id AND f.kind='Retorno combinado concluído')
    AND EXISTS(SELECT 1 FROM crm_reactivation_events e WHERE e.run=crm_reactivation_runs.id AND e.kind='Contato registrado'
      AND json_extract(e.document,'$.outcome') IN ('Resposta recebida','Interesse recuperado') AND json_extract(e.document,'$.due')<>'')` : "";
  const [updated] = await ctx.db.batch([
    ctx.db.prepare(`UPDATE crm_reactivation_runs SET status=?,step=step+?,updated=?,revision=revision+1
      WHERE id=? AND revision=? AND ${scope.sql} AND ${activeClient("crm_reactivation_runs.company")} ${authorization} ${link} ${manual}`)
      .bind(status,advance,now,run.id,run.revision,...scope.args,...(action==="link" ? [command.deal] : [])),
    ctx.db.prepare(eventSql).bind(request,run.company,run.id,ctx.id,now,kind,JSON.stringify(document),hash),
    ...after,
  ]);
  return updated.meta.changes ? reply({ revision: run.revision+1, ...(action==="link" ? { deal:command.deal } : {}) }) : conflict();
}

export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) return error("Origem inválida.",403);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return error("Formato inválido.",415);
  const raw = await req.text();
  if (raw.length > 48_000) return error("O conteúdo ultrapassou o limite.",413);
  const command = commandSchema.safeParse(await Promise.resolve().then(() => JSON.parse(raw)).catch(() => null));
  if (!command.success) return error("Confira os dados antes de continuar.");
  try {
    const ctx = await getCrmMember();
    if (!ctx) return error("Entre para acessar a reativação.",401);
    const value = command.data;
    if (value.action === "draft") {
      const scope = accountScope(ctx,"c.id");
      const selected = [...new Set(value.draft.companies)];
      const visible = await ctx.db.prepare(`SELECT count(*) total FROM crm_companies c WHERE ${scope.sql}
        AND ${activeClient("c.id")} AND c.id IN (SELECT value FROM json_each(?))`).bind(...scope.args,JSON.stringify(selected)).first<number>("total");
      if (visible !== selected.length) return unavailable();
      const document = JSON.stringify({ ...value.draft, companies:selected });
      const saved = await ctx.db.prepare(`INSERT INTO crm_reactivation_drafts(id,owner,document,revision)
        SELECT ?,?,?,1 WHERE ?=0 OR EXISTS(SELECT 1 FROM crm_reactivation_drafts WHERE id=? AND owner=?)
        ON CONFLICT(id) DO UPDATE SET document=excluded.document,revision=crm_reactivation_drafts.revision+1
        WHERE crm_reactivation_drafts.owner=? AND crm_reactivation_drafts.revision=? RETURNING revision`)
        .bind(value.id,ctx.id,document,value.revision,value.id,ctx.id,ctx.id,value.revision).first();
      if (saved) return reply(saved);
      const retried = await ctx.db.prepare("SELECT revision FROM crm_reactivation_drafts WHERE id=? AND owner=? AND document=?")
        .bind(value.id,ctx.id,document).first();
      return retried ? reply(retried) : conflict();
    }
    if (value.action === "start") return await start(ctx,value.id,value.revision);
    const hash = await fingerprint(JSON.stringify(value));
    const scope = accountScope(ctx,"e.company");
    const receipt = () => ctx.db.prepare(`SELECT e.author,e.fingerprint FROM crm_reactivation_events e
      WHERE e.id=? AND ${scope.sql} AND ${activeClient("e.company")}`).bind(value.request,...scope.args)
      .first<{ author:string; fingerprint:string }>();
    const replay = async () => {
      const recorded = await receipt();
      return recorded ? recorded.author===ctx.id && recorded.fingerprint===hash
        ? reply({ ok:true, ...(value.action==="link" ? { deal:value.deal } : {}) }) : conflict() : null;
    };
    const previous = await replay();
    if (previous) return previous;
    try {
      const response = value.action === "profile" ? await saveProfile(ctx,value,hash) : await mutateRun(ctx,value,hash);
      return response.status === 409 ? (await replay()) ?? response : response;
    } catch (problem) {
      const recorded = await replay();
      if (recorded) return recorded;
      if (String(problem).includes("UNIQUE constraint failed")) return conflict();
      throw problem;
    }
  } catch {
    return error("Não foi possível salvar a alteração. Tente novamente.",503);
  }
}
