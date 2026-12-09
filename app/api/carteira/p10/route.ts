import { z } from "zod";
import { readJsonRequest, RequestBodyError } from "../../../../lib/http-body";
import { fail, fingerprint, long, reply, required, sameOrigin, text, uuid } from "../../../conteudo/server";
import { normalize, today } from "../../../crm/model";
import { canAccessAccount, getCrmMember, type WorkspaceSession } from "../../../crm/session";
import { insertDeliveryTask } from "../../../execucao/task-create";
import { activeClient, isArchiveConflict } from "../../../lixeira/server";
import { projectAccess } from "../../../projetos/access";
import { validDate } from "../../../carteira/csv";
import { niches, pico, type Profile } from "../../../carteira/model";
import { priorityLevels, relationships, type Commitment, type Minute, type Onboarding } from "../../../carteira/p10-model";
import { accountMinute, latestRecord, linkMinuteDecision, loadP10, type P10Row } from "../../../carteira/p10-server";

export const dynamic = "force-dynamic";
const date = z.string().refine(validDate, "Informe uma data válida.");
const optionalDate = date.or(z.literal(""));
const stage = z.enum(pico);
const pointer = z.object({ id: uuid, version: z.number().int().positive() });
const action = z.object({ id: uuid, title: text, owner: text, due: optionalDate, done: z.boolean(),
  task: uuid.optional(), decision: uuid.optional(), suggestion: text.optional() });
const actions = z.array(action).max(40).refine((rows) => new Set(rows.map((a) => a.id)).size === rows.length);
const onboarding = z.object({
  name: text, niche: z.enum(niches), segment: text, owner: text, contact: text,
  email: z.string().trim().max(254).email().or(z.literal("")), phone: text,
  relationship: z.enum(relationships), service: text, cycle: text, situation: long, objective: long,
  stage, metric: z.number().int().min(0).max(3), target: text.refine((n) => n === "" || /^\d+(\.\d{1,2})?$/.test(n) && Number(n) <= 100),
  step: z.number().int().min(0).max(3), complete: z.boolean(),
});
const plan = z.object({ title: required, stage, situation: long, objective: required, metric: required, target: required,
  start: date, due: date, owner: required, project: text, actions });
const minute = z.object({ title: text, day: optionalDate, owner: text, objective: long, evidence: long,
  discussed: long, nextReview: optionalDate, plan: text, actions, participants: z.array(required).max(60),
  status: z.enum(["Rascunho", "Concluída", "Precisa revisar"]) });
const base = { command: uuid, id: required, company: text, revision: z.number().int().nonnegative() };
const wire = z.discriminatedUnion("kind", [
  z.object({ ...base, kind: z.literal("onboarding"), data: onboarding }),
  z.object({ ...base, kind: z.literal("plan"), data: plan }),
  z.object({ ...base, kind: z.literal("minute"), data: minute }),
  z.object({ ...base, kind: z.literal("suggestion"), data: z.object({ title: required, stage, service: text, criteria: required, priority: z.enum(priorityLevels) }) }),
  z.object({ ...base, kind: z.literal("focus"), data: z.object({ stage, reason: required }) }),
  z.object({ ...base, kind: z.literal("task"), action: uuid, owner: required, due: date, title: required }),
  z.object({ ...base, kind: z.literal("comment"), text: required }),
  z.object({ ...base, kind: z.literal("link"), decision: pointer }),
]);

export async function GET(req: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para acessar o Método PICO.", 401);
    const query = new URL(req.url).searchParams;
    const company = text.safeParse(query.get("conta") || "");
    const minute = text.safeParse(query.get("ata") || "");
    if (!company.success || !minute.success) return fail("Vínculo inválido.");
    return reply(await loadP10(session, company.data, minute.data));
  } catch {
    return fail("Não foi possível carregar Clientes e PICO.", 503);
  }
}

async function memberAllowed(session: WorkspaceSession, member: string, company: string) {
  if (!(await session.db.prepare("SELECT 1 FROM crm_members WHERE id=?").bind(member).first())) return false;
  return session.admin || member === session.id || (!!company && await canAccessAccount({ ...session, id: member }, company));
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para acessar o Método PICO.", 401);
    const value = wire.safeParse(await readJsonRequest(req, 100_000));
    if (!value.success) return fail(value.error.issues[0]?.message === "Informe uma data válida."
      ? "Informe uma data válida." : "Confira os campos e os limites do formulário.");
    const input = value.data;
    const { db, id: author } = session;
    const kind = input.kind === "task" || input.kind === "comment" || input.kind === "link" ? "minute" : input.kind;
    let { company } = input;
    if (kind === "suggestion" && (!session.admin || company)) return fail("A curadoria exige um administrador.", 403);
    if (kind !== "onboarding" && kind !== "suggestion" && !company) return fail("Selecione uma conta.");
    if (company && !(await canAccessAccount(session, company))) return fail("Conta indisponível.", 404);
    if (company && !(await db.prepare(`SELECT 1 FROM crm_accounts WHERE company=? AND ${activeClient("company")}`).bind(company).first()))
      return fail("Conta indisponível ou arquivada.", 409);

    const previous = await db.prepare(`SELECT r.* FROM carteira_records r WHERE r.kind=? AND r.id=? AND ${latestRecord("r")}`)
      .bind(kind, input.id).first<P10Row>();
    const legacy = previous ? JSON.parse(previous.data) : null;
    if (previous && ((previous.company !== company && !(kind === "onboarding" && !company && previous.creator === author))
      || (kind === "onboarding" && !previous.company && previous.creator !== author)
      || (kind === "minute" && legacy.status === "Rascunho" && previous.creator !== author && !session.admin)))
      return fail("Registro indisponível.", 404);
    const hash = await fingerprint(JSON.stringify(input));
    const receipt = async () => {
      const record = await db.prepare("SELECT * FROM carteira_records WHERE command=?").bind(input.command).first<P10Row>();
      if (!record) return null;
      return record.author === author && record.fingerprint === hash
        ? reply({ id: record.id, revision: record.revision, company: record.company,
          task: input.kind === "task" ? (JSON.parse(record.data) as Minute).actions.find((a) => a.id === input.action)?.task : undefined })
        : fail("O pedido já foi usado.", 409);
    };
    const replay = await receipt();
    if (replay) return replay;
    if (input.kind === "task" && previous) {
      const existing = (legacy as Minute).actions.find((a) => a.id === input.action)?.task;
      if (existing) return reply({ id: input.id, revision: previous.revision, company, task: existing });
    }
    if ((previous?.revision || 0) !== input.revision)
      return fail("Outra sessão atualizou este registro. Reabra para conferir antes de salvar.", 409);
    if (["task", "comment", "link"].includes(input.kind) && !previous) return fail("Salve a ata primeiro.", 409);
    if (kind === "onboarding" && company && !previous && input.id !== company) return fail("Use o cadastro da própria conta.");
    if (kind === "focus" && input.id !== company) return fail("Use a jornada da própria conta.");

    const at = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];
    const add = (sql: string, ...args: (string | number | null)[]) => statements.push(db.prepare(sql).bind(...args));
    const sequence = kind === "onboarding" || kind === "focus"
      ? await db.prepare("SELECT coalesce(max(version),0)+1 seq FROM carteira_commands").first<number>("seq") : null;
    function saveProfile(profileCompany: string, profile: Profile) {
      add("INSERT INTO carteira_commands(version,id,author,fingerprint) VALUES(?,?,?,?)", sequence!, input.command, author, hash);
      add("INSERT INTO carteira_profiles(company,data) VALUES(?,?) ON CONFLICT(company) DO UPDATE SET data=excluded.data",
        profileCompany, JSON.stringify(profile));
    }
    let payload: unknown;
    let task: string | undefined;
    switch (input.kind) {
      case "onboarding": {
        if (previous && (legacy as Onboarding).complete && !input.data.complete) return fail("A configuração já foi concluída.", 409);
        const config = input.data;
        if (config.complete) {
          if (!config.name || !config.owner || !config.segment || !config.service || !config.situation || !config.objective || config.target === "")
            return fail("Preencha as informações obrigatórias das quatro etapas.");
          if (!company) {
            company = normalize(config.name);
            if (!company) return fail("Informe um nome de empresa válido.");
            const existing = await db.prepare("SELECT 1 FROM crm_companies WHERE id=?").bind(company).first();
            if (existing) {
              if (!(await canAccessAccount(session, company))) return fail("Conta indisponível.", 404);
              if (await db.prepare("SELECT 1 FROM crm_accounts WHERE company=?").bind(company).first())
                return fail("Esta empresa já está na Carteira. Abra a ficha para continuar a configuração.", 409);
            } else add("INSERT INTO crm_companies(id,name) VALUES(?,?)", company, config.name);
            if (!existing && !session.admin && config.owner !== author) return fail("Cadastre a conta com você como responsável.", 403);
            add("INSERT INTO crm_accounts(company,since) VALUES(?,?)", company, today());
            for (const member of new Set([author, config.owner])) {
              add("INSERT OR IGNORE INTO workspace_permissions(member,scope,target,grantedBy,grantedAt) VALUES(?,'account',?,?,?)",
                member, company, author, at);
            }
          }
          if (!(await memberAllowed(session, config.owner, input.company))) return fail("Escolha um responsável com acesso à conta.", 403);
          const current = await db.prepare("SELECT data FROM carteira_profiles WHERE company=?").bind(company).first<string>("data");
          const profile = current ? JSON.parse(current) as Profile : null;
          if (profile && profile.niche !== config.niche &&
            await db.prepare("SELECT 1 FROM carteira_measures WHERE company=? LIMIT 1").bind(company).first())
            return fail("O modelo de funil está em uso nas medições existentes.");
          saveProfile(company, { company, owner: config.owner, niche: config.niche, metric: config.metric,
            stage: config.stage, target: Number(config.target), radarIds: profile?.radarIds || [],
            diagnosis: { Posicionar: "", Impulsionar: "", Converter: "", Otimizar: "", ...profile?.diagnosis, [config.stage]: config.situation },
          });
        }
        payload = config;
        break;
      }
      case "focus": {
        const found = await db.prepare("SELECT data FROM carteira_profiles WHERE company=?").bind(company).first<string>("data");
        if (!found) return fail("Conclua a configuração do cliente antes de definir o foco.");
        saveProfile(company, { ...JSON.parse(found), stage: input.data.stage });
        payload = input.data;
        break;
      }
      case "plan": {
        if (input.data.due < input.data.start || !await memberAllowed(session, input.data.owner, company))
          return fail("Confira o período e o responsável do plano.");
        if (input.data.project) {
          const scope = projectAccess(session, "p", "active");
          if (!await db.prepare(`SELECT 1 FROM projects p WHERE p.id=? AND p.company=? AND ${scope.sql}`)
            .bind(input.data.project, company, ...scope.args).first()) return fail("Projeto indisponível para esta conta.", 404);
        } else if (legacy?.project) {
          const scope = projectAccess(session, "p", "active");
          if (!await db.prepare(`SELECT 1 FROM projects p WHERE p.id=? AND p.company=? AND ${scope.sql}`)
            .bind(legacy.project, company, ...scope.args).first()) input.data.project = legacy.project;
        }
        if (input.data.actions.some((a) => !a.title || !a.owner || !a.due || a.task || a.decision))
          return fail("Inclua título, responsável e prazo em cada ação do plano.");
        for (const a of input.data.actions) if (!await memberAllowed(session, a.owner, company)) return fail("Confira os responsáveis pelas ações.");
        payload = input.data;
        break;
      }
      case "minute": {
        const updated = input.data;
        if (updated.status !== "Rascunho" && (!updated.title || !updated.day || !updated.owner || !updated.objective))
          return fail("Informe o título, a data, o responsável e o objetivo para concluir.");
        if (legacy?.status && legacy.status !== "Rascunho" && updated.status === "Rascunho")
          return fail("Use o status Precisa revisar para reabrir a ata.");
        if (updated.nextReview && updated.day && updated.nextReview < updated.day)
          return fail("A próxima revisão deve ocorrer após a reunião.");
        if (updated.plan && !await db.prepare("SELECT 1 FROM carteira_records WHERE kind='plan' AND id=? AND company=? LIMIT 1")
          .bind(updated.plan, company).first()) return fail("Escolha um plano da própria conta.");
        const people = new Set([updated.owner, ...updated.participants, ...updated.actions.map((a) => a.owner)].filter(Boolean));
        for (const member of people) if (!await memberAllowed(session, member, company)) return fail("Selecione pessoas com acesso à conta.", 403);
        if (updated.status === "Concluída" && updated.actions.some((a) => !a.title || !a.owner || !a.due))
          return fail("Informe título, responsável e prazo para os compromissos antes de concluir.");
        const priorActions: Commitment[] = legacy?.actions || [];
        if (priorActions.some((a) => a.task && !updated.actions.some((b) => b.id === a.id)))
          return fail("Mantenha os compromissos que já têm tarefa.");
        const links = await db.prepare("SELECT decision FROM carteira_minute_decisions WHERE minute=?")
          .bind(input.id).all<{ decision: string }>();
        if (updated.actions.some((a) => a.decision && !links.results.some((l) => l.decision === a.decision)))
          return fail("Vincule a decisão à ata antes de associá-la a um compromisso.");
        payload = { ...updated, actions: updated.actions.map((a) => {
          const prior = priorActions.find((p) => p.id === a.id);
          return prior?.task ? prior : { ...a, task: undefined };
        }),
          comments: legacy?.comments || [] };
        break;
      }
      case "link": {
        if (!await accountMinute(session, company, input.id)) return fail("Ata indisponível.", 404);
        const found = await db.prepare("SELECT 1 FROM carteira_decisions WHERE id=? AND company=? AND version=?")
          .bind(input.decision.id, company, input.decision.version).first();
        if (!found) return fail("Decisão ou versão indisponível para esta conta.", 404);
        statements.push(linkMinuteDecision(db, input.id, input.decision.id, input.decision.version));
        payload = legacy;
        break;
      }
      case "task": {
        const source = legacy as Minute;
        const commitment = source.actions.find((a) => a.id === input.action);
        if (!commitment || commitment.done) return fail("Compromisso indisponível.");
        if (!await memberAllowed(session, input.owner, company)) return fail("Escolha um responsável com acesso à conta.", 403);
        task = crypto.randomUUID();
        statements.push(insertDeliveryTask(db, { id: task, company, kind: "Solicitação", owner: input.owner,
          title: input.title, due: input.due, estimate: null }));
        const linkedPlan = source.plan ? await db.prepare(`SELECT json_extract(r.data,'$.project') project
          FROM carteira_records r WHERE r.kind='plan' AND r.id=? AND r.company=? AND ${latestRecord("r")}`)
          .bind(source.plan, company).first<string>("project") : null;
        let project: string | null = null;
        if (linkedPlan) {
          const scope = projectAccess(session, "p", "active");
          project = await db.prepare(`SELECT p.id FROM projects p WHERE p.id=? AND p.company=? AND ${scope.sql}
            AND (p.owner=? OR EXISTS(SELECT 1 FROM project_members pm WHERE pm.project=p.id AND pm.member=?))`)
            .bind(linkedPlan, company, ...scope.args, input.owner, input.owner).first<string>("id");
        }
        add("INSERT INTO carteira_task_links(task,minute,commitment,company,decision,project) VALUES(?,?,?,?,?,?)",
          task, input.id, commitment.id, company, commitment.decision || null, project);
        if (project) {
          add("INSERT INTO project_links(project,kind,scope,target,linked,revision,command) VALUES(?,'task','',?,1,1,?)",
            project, task, input.command);
          add("INSERT INTO project_events(command,project,author,action,detail,target,at) VALUES(?,?,?,?,?,?,?)",
            input.command, project, author, "Tarefa criada a partir de uma ata", "", JSON.stringify({ kind: "task", id: task, scope: "" }), at);
        }
        payload = { ...source, actions: source.actions.map((a) => a.id === input.action
          ? { ...a, title: input.title, owner: input.owner, due: input.due, task } : a) };
        break;
      }
      case "comment":
        if ((legacy.comments || []).length >= 100) return fail("A ata atingiu o limite de comentários.");
        payload = { ...legacy, comments: [...legacy.comments, { text: input.text, at, author }] };
        break;
      case "suggestion":
        payload = input.data;
        break;
    }
    const revision = input.revision + 1;
    add("INSERT INTO carteira_records(kind,id,revision,company,creator,author,at,command,fingerprint,data) VALUES(?,?,?,?,?,?,?,?,?,?)",
      kind, input.id, revision, company, previous?.creator || author, author, at, input.command, hash, JSON.stringify(payload));
    try {
      await db.batch(statements);
    } catch (error) {
      const retry = await receipt();
      if (retry) return retry;
      if (/unique|constraint/i.test(String(error))) return fail("O registro mudou. Reabra antes de concluir a alteração.", 409);
      throw error;
    }
    return reply({ id: input.id, revision, company, task });
  } catch (error) {
    if (error instanceof RequestBodyError) return fail(error.message, error.status);
    if (isArchiveConflict(error)) return fail("Restaure a conta antes de editar.", 409);
    return fail("Não foi possível salvar. Tente novamente.", 503);
  }
}
