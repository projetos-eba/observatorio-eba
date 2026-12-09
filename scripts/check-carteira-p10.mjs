import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const routes = { portfolio: "/api/carteira", workspace: "/api/carteira/p10", crm: "/api/crm", tasks: "/api/execucao" };
const date = new Date("2025-10-06T12:00:00Z");
const day = date.toISOString().slice(0, 10);

export async function checkCarteiraP10({ call, db, origin, headers, peer, unscoped, admin }) {
  async function get(path, who = headers) {
    const response = await call(path, { headers: who });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    return data;
  }
  async function send(path, data, status = 200, who = headers) {
    const response = await call(path, { method: "POST", headers: { ...who, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  const workspace = (input, status, who) => send(routes.workspace, { command: randomUUID(), ...input }, status, who);
  const portfolio = async (change, status, who) => {
    const id = randomUUID();
    const { version } = await get(routes.portfolio, who);
    const saved = await send(routes.portfolio, { id, version, change }, status, who);
    return { ...saved, id };
  };

  const company = "verdejante p10";
  const owner = "cf-access:editor";
  const won = randomUUID();
  await send(routes.crm, { action: "create", deal: won, requestId: randomUUID(), revision: 0, values: {
    company: "Verdejante P10", name: "Contato P10", email: "contato-p10@example.test",
  } }, 201);
  await send(routes.crm, { action: "won", deal: won, requestId: randomUUID(), revision: 1, values: {
    goal: "Qualificar demanda", scope: "Performance", terms: "Mensal", once: 1000, lead: owner, first: "Onboarding", date: day,
  } });
  let account = (await get(routes.portfolio)).accounts.find((a) => a.company === company);
  assert.equal(account.contracts[0].id, won);
  assert.equal((await get(routes.workspace)).contacts.find((a) => a.company === company).name, "Contato P10");
  await db.prepare("INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt) VALUES('cf-access:peer','account',?,'cf-access:editor',?)").bind(company, day).run();

  const setup = { name: account.name, niche: "outros", segment: "Tecnologia", owner, contact: "Contato P10", email: "contato-p10@example.test",
    phone: "", relationship: "Novo cliente", service: "Performance", cycle: "Mensal", situation: "Diagnóstico inicial", objective: "Aumentar conversão",
    stage: "Posicionar", metric: 1, target: "70", step: 2, complete: false };
  const draft = { kind: "onboarding", company, id: company, revision: 0, data: setup };
  const key = randomUUID();
  const saved = await workspace({ ...draft, command: key });
  assert.equal((await workspace({ ...draft, command: key })).revision, saved.revision);
  assert.equal((await get(routes.workspace)).records.onboarding.find((r) => r.id === company).data.step, 2);
  await workspace({ ...draft, data: { ...setup, step: 3 } }, 409);
  await workspace({ ...draft, revision: saved.revision, data: { ...setup, step: 3, complete: true } });
  account = (await get(routes.portfolio)).accounts.find((a) => a.company === company);
  assert.equal(account.contracts[0].id, won);
  await workspace({ ...draft, id: randomUUID(), company: "" });
  assert(!(await get(routes.workspace, admin)).records.onboarding.some((r) => !r.company && r.data.name === setup.name));

  const manualId = randomUUID();
  const manualData = { ...setup, name: "Conta Direta P10", step: 3, complete: true };
  const manual = await workspace({ ...draft, id: manualId, company: "", data: manualData });
  assert.equal(manual.company, "conta direta p10");
  assert.equal((await get(routes.portfolio)).accounts.find((a) => a.company === manual.company).contracts.length, 0);
  await workspace({ ...draft, id: manualId, company: manual.company, revision: manual.revision,
    data: { ...manualData, cycle: "Trimestral" } });
  assert.equal((await get(routes.workspace)).records.onboarding.find((r) => r.id === manualId).data.cycle, "Trimestral");
  const focus = { kind: "focus", company, id: company, revision: 0, data: { stage: "Converter", reason: "Há volume para medir a conversão." } };
  const moves = await Promise.all([focus, { ...focus, data: { stage: "Otimizar", reason: "Alternativa concorrente." } }].map((input) => call(routes.workspace, {
    method: "POST", headers: { ...headers, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ ...input, command: randomUUID() }),
  })));
  assert.deepEqual(moves.map((r) => r.status).sort(), [200, 409]);
  const current = (await get(routes.workspace)).records.focus.find((r) => r.company === company);
  assert.equal((await get(routes.portfolio)).profiles.find((p) => p.company === company).stage, current.data.stage);
  await workspace({ ...focus, revision: 1 }, 404, unscoped);
  await workspace({ kind: "suggestion", id: randomUUID(), revision: 0, company: "", data: { title: "Teste", stage: "Converter", service: "Performance", criteria: "Há evidência", priority: "Alta" } }, 403, peer);

  const project = randomUUID();
  await db.prepare(`INSERT INTO projects(id,creator,type,owner,company,title,objective,category,due,status,revision,command,created,updated)
    VALUES(?,?,'Cliente',?,?,'Aquisição P10','Converter','Campanha',?,'Ativo',1,?,?,?)`)
    .bind(project, owner, owner, company, day, randomUUID(), day, day).run();
  const plan = randomUUID();
  await workspace({ kind: "plan", company, id: plan, revision: 0, data: { title: "Ciclo P10", stage: "Converter",
    situation: setup.situation, objective: "Dobrar conversões", metric: "Conversões", target: "10", start: day, due: day, owner,
    project, actions: [] } });
  assert.equal((await get(routes.workspace, peer)).records.plan.find((r) => r.id === plan).data.project, "");
  const measure = await portfolio({ kind: "measure", rows: [{ company, week: day, counts: [100, 70, 30, 10], source: "Relatório de outubro" }] });
  const newer = await portfolio({ kind: "measure", rows: [{ company, week: day, counts: [100, 80, 31, 11], source: "Relatório corrigido" }] });
  assert(newer.version > measure.version);
  const minute = randomUUID();
  const action = randomUUID();
  const minuteData = { title: "Revisão P10", day, owner, participants: [owner], objective: "Revisar decisões do ciclo", evidence: "Evidência usada na revisão.",
    discussed: "Pontos da reunião", nextReview: day, plan, status: "Rascunho",
    actions: [{ id: action, title: "Testar formulário", owner, due: day, done: false }] };
  const first = await workspace({ kind: "minute", company, id: minute, revision: 0, data: minuteData });
  assert(!(await get(routes.workspace, peer)).records.minute.some((r) => r.id === minute));
  const decision = await portfolio({ kind: "decision", company, stage: "Converter", action: "Testar", reason: "Decisão com snapshot", title: "Revisar formulário",
    evidence: "Evidência original", step: "Testar formulário", owner, due: day, deadline: day, priority: "Alta", impact: "Taxa de conversão",
    radarId: "", measurement: { week: day, version: measure.version }, minute });
  const review = { kind: "review", id: decision.id, priorVersion: decision.version, outcome: "Ajustar", note: "Revisão feita na ata", owner, due: day,
    step: "Ajustar formulário", minute };
  const revised = await portfolio(review);
  await portfolio(review, 409);
  const links = (await get(routes.workspace)).decisions.filter((d) => d.minute === minute);
  assert.deepEqual(links.map((d) => [d.decision, d.version]), [[decision.id, revised.version], [decision.id, decision.version]]);
  const pin = await get(routes.portfolio + "?" + new URLSearchParams({ registro: "decisao", conta: company, chave: decision.id, versao: String(revised.version) }));
  assert.equal(pin.measurement.version, measure.version);

  const complete = await workspace({ kind: "minute", company, id: minute, revision: first.revision,
    data: { ...minuteData, status: "Concluída", actions: [{ ...minuteData.actions[0], decision: decision.id }] } });
  assert((await get(routes.workspace, peer)).records.minute.some((r) => r.id === minute));
  const taskCommand = { kind: "task", company, id: minute, revision: complete.revision, action, owner,
    title: "Testar formulário", due: day };
  const task = await workspace(taskCommand);
  assert.equal((await workspace(taskCommand)).task, task.task);
  const destination = (await get(routes.tasks + "?tarefa=" + task.task)).tasks[0];
  assert.equal(destination.id, task.task);
  assert.equal(destination.minute, minute);
  assert.equal(destination.decision, decision.id);
  assert.equal(destination.project, project);
  assert.equal((await get(routes.tasks + "?tarefa=" + task.task, peer)).tasks[0].project, null);
  assert(await db.prepare("SELECT 1 FROM project_links WHERE project=? AND target=? AND kind='task'").bind(project, task.task).first());
  assert.equal((await db.prepare("SELECT count(*) n FROM carteira_task_links WHERE minute=?").bind(minute).first()).n, 1);
  await workspace({ ...taskCommand, revision: task.revision }, 404, unscoped);
  assert.equal((await get(routes.workspace + "?ata=" + minute, unscoped)).revisions.length, 0);
  assert.equal((await get(routes.workspace + "?ata=" + minute, peer)).revisions.length, 3);
  console.log("P10: passagem e retomada, isolamento, concorrência, evidência versionada, revisão em ata e tarefa idempotente.");
}
