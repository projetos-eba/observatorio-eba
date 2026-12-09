import { z } from "zod";
import { fingerprint } from "../../lib/fingerprint";
import { radarId } from "../../lib/radar-store";
import { validDate } from "../carteira/csv";
import { activeClient } from "../lixeira/server";
import { accountScope, type WorkspaceSession } from "../crm/session";
import { experimentAccess, projectAccess } from "../projetos/access";
import { activeMaterial } from "../conteudo/biblioteca/server";
import { loadSignal, RadarError, readExperiment, revision, title } from "../radar/flow-server";
import { externalHref } from "../radar/flow-model";
import { contexts, statuses, outcomes, nextSteps, type Experiment } from "./model";

const short = z.string().trim().max(500);
const long = z.string().trim().max(12000);
const date = z.union([z.literal(""),z.string().refine(validDate)]);
const pointer = z.object({ id:radarId, version:revision }).strict();
const plan = z.object({
  title, hypothesis:long, variable:short, metric:short, context:z.enum(contexts),
  objective:short, theme:short, methodology:long, startDate:date, endDate:date, reviewDate:date,
  owner:z.string().min(1).max(240), company:z.string().max(240), project:z.string().max(240),
  variants:z.object({a:short,b:short}).strict().optional(), recordId:radarId.or(z.literal("")),
  reference:pointer.optional(), parent:pointer.optional(), repeat:z.enum(["Repetir","Ajustar"]).optional(),
  status:z.enum(statuses.slice(0,2) as ["Planejado","Em andamento"]),
}).strict();
const optionalUrl = z.string().trim().max(4000).refine(s=>!s || !!externalHref(s));
const update = z.discriminatedUnion("action",[
  z.object({ action:z.literal("plan"), data:plan }).strict(),
  z.object({ action:z.literal("task"), title }).strict(),
  z.object({ action:z.literal("check"), task:z.string().uuid(), done:z.boolean() }).strict(),
  z.object({ action:z.literal("log"), note:long.pipe(z.string().min(1)), url:optionalUrl }).strict(),
  z.object({ action:z.literal("complete"), outcome:z.enum(outcomes), result:long.pipe(z.string().min(1)),
    limitations:long, learning:long.pipe(z.string().min(1)), nextStep:z.enum(nextSteps) }).strict(),
]);
const command = z.object({ id:radarId, command:z.string().uuid(), revision, change:update }).strict();
const locked = "Este experimento mudou. Reabra a versão atual.";
const unavailable = "Experimento indisponível.";

async function validateContext(session: WorkspaceSession, company: string, project: string) {
  const { db } = session;
  if (company) {
    const scope = accountScope(session,"a.company");
    const visible = await db.prepare(`SELECT 1 FROM crm_accounts a WHERE a.company=? AND ${scope.sql} AND ${activeClient("a.company")}`)
      .bind(company,...scope.args).first();
    if (!visible) throw new RadarError("Cliente indisponível.",404);
  }
  if (project) {
    const access = projectAccess(session,"p","active");
    const row = await db.prepare(`SELECT coalesce(p.company,'') company FROM projects p WHERE p.id=? AND ${access.sql}`)
      .bind(project,...access.args).first<{company:string}>();
    if (!row || row.company !== company) throw new RadarError("Selecione um projeto disponível no contexto do cliente.",404);
  }
}

async function getPlan(session: WorkspaceSession, input: z.infer<typeof plan>, prior: Experiment | null) {
  const { company, project, recordId, reference, parent } = input;
  if (prior?.flow && ((prior.company || "") !== company || (prior.project || "") !== project))
    throw new RadarError("O contexto consta no histórico. Crie outro teste para alterar o cliente ou projeto.",409);
  if (prior?.project && prior.project !== project || prior?.company && prior.company !== company)
    throw new RadarError("Preserve o projeto e o cliente de origem.",409);
  if (!prior?.flow || !prior.revision) await validateContext(session,company,project);
  if (input.startDate && input.endDate && input.endDate < input.startDate ||
      input.reviewDate && input.startDate && input.reviewDate < input.startDate)
    throw new RadarError("Use datas iguais ou posteriores ao início.");
  if (input.status === "Em andamento" && (!input.hypothesis || !input.variable || !input.metric || !input.startDate || !input.endDate || !input.reviewDate))
    throw new RadarError("Preencha hipótese, variável, métrica, período e data de revisão para iniciar.");
  if (input.status === "Em andamento" && input.variants && (!input.variants.a || !input.variants.b))
    throw new RadarError("Descreva as duas versões do teste A/B.");
  if (prior?.flow && prior.status !== "Planejado" && input.status === "Planejado")
    throw new RadarError("O experimento já foi iniciado.",409);
  if (input.owner !== session.id && !await session.db.prepare("SELECT 1 FROM crm_members WHERE id=?")
    .bind(input.owner).first()) throw new RadarError("Responsável indisponível.");
  const material = reference && await activeMaterial(session.db,"eba",reference.id,reference.version);
  if (material?.knowledge?.status === "pending_review") throw new RadarError("Use uma referência revisada.",409);
  const source = recordId ? await loadSignal(session.db,recordId) : null;
  if (recordId && !source) throw new RadarError("Novidade indisponível.",404);
  if (parent) {
    const previous = await readExperiment(session,parent.id,parent.version);
    if (!previous?.completed || previous.company !== company || previous.project !== project || !input.repeat)
      throw new RadarError("Use uma conclusão do mesmo contexto para repetir ou ajustar.",409);
  }
  if (prior && input.parent?.id === prior.id) throw new RadarError("Selecione outro experimento de origem.");
  return { ...input, result: prior?.result || "", learning: prior?.learning || "",
    ...(source ? { sourceRevision: prior?.recordId === recordId ? prior.sourceRevision ?? source.revision : source.revision } : {}) };
}

export async function saveExperiment(session: WorkspaceSession, raw: unknown) {
  const input = command.parse(raw);
  const { db } = session;
  const { id, revision: expected, change } = input;
  const hash = await fingerprint(JSON.stringify([session.id,change]));
  const scope = experimentAccess(session,"s.id");
  const current = await readExperiment(session,id);
  if (!current && await db.prepare("SELECT 1 FROM store_entries WHERE collection='tests' AND id=?").bind(id).first())
    throw new RadarError(unavailable,404);
  async function receipt() {
    return db.prepare(`SELECT r.revision,json_extract(r.data,'$.hash') hash FROM radar_experiment_versions r
      JOIN store_entries s ON s.collection='tests' AND s.id=r.id WHERE r.id=? AND r.revision=?
      AND r.author=? AND json_extract(r.data,'$.command')=? AND ${scope.sql}`)
      .bind(id,expected+1,session.id,input.command,...scope.args).first<{ revision:number; hash:string }>();
  }
  const replay = await receipt();
  if (replay) {
    if (replay.hash !== hash) throw new RadarError(locked,409);
    return { id, revision: replay.revision };
  }
  if ((current?.revision ?? 0) !== expected) throw new RadarError(locked,409);
  if (current?.status === "Concluído") throw new RadarError("Esta conclusão foi registrada. Use Repetir ou Ajustar para um novo teste.",409);
  const now = new Date().toISOString();
  let data: Record<string,unknown>;
  if (change.action === "plan") {
    data = { ...current, ...await getPlan(session,change.data,current) };
  } else if (change.action === "task" || change.action === "check") {
    if (!current) throw new RadarError(unavailable,404);
    const tasks = current.tasks || [];
    if (change.action === "task") {
      if (tasks.length >= 40) throw new RadarError("Limite de tarefas do teste atingido.",409);
      data = { ...current,tasks:[...tasks,{id:input.command,title:change.title,done:false}] };
    } else {
      if (!tasks.some(task=>task.id===change.task)) throw new RadarError("Tarefa indisponível.",404);
      data = { ...current,tasks:tasks.map(task=>task.id===change.task ? {...task,done:change.done} : task) };
    }
  } else {
    if (!current || current.status !== "Em andamento") throw new RadarError("Inicie o experimento antes de registrar a execução.",409);
    if (change.action === "log") {
      const previous = current.evidence || [];
      if (previous.length >= 60) throw new RadarError("Limite de registros deste experimento atingido.",409);
      data = { ...current, evidence:[...previous,{ id:input.command, note:change.note, url:change.url, at:now, author:session.id }] };
    } else {
      const { outcome, result, limitations, learning, nextStep } = change;
      if (outcome === "Inconclusivo" && !limitations) throw new RadarError("Explique a limitação do resultado inconclusivo.");
      data = { ...current, status:"Concluído", outcome,result,limitations,learning,nextStep,completed:now };
    }
  }
  delete data.revision;
  delete data.example;
  const payload = JSON.stringify({ ...data, id, flow:1, author:session.id, updated:now, command:input.command, hash });
  const inserted = expected === 0
    ? await db.prepare("INSERT OR IGNORE INTO store_entries(collection,id,data,revision) VALUES('tests',?,?,1)")
      .bind(id,payload).run()
    : await db.prepare(`UPDATE store_entries AS s SET data=?,revision=revision+1
        WHERE collection='tests' AND id=? AND revision=? AND ${scope.sql}`)
      .bind(payload,id,expected,...scope.args).run();
  if (!inserted.meta.changes && (await receipt())?.hash !== hash) throw new RadarError(locked,409);
  return { id, revision: expected+1 };
}
