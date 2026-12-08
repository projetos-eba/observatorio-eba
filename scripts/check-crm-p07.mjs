import assert from "node:assert/strict";

export async function checkCrmP07({ base, identity, day, company, priorDeals, openDeal }) {
  const api = "/api/crm/reativacao";
  const uuid = () => crypto.randomUUID();
  const nextDay = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
  const send = (query, command, person = "comercial", path = api) => fetch(base + path + query, {
    method: command ? "POST" : "GET",
    headers: { ...identity(person), origin: base, "content-type": "application/json" },
    body: command ? JSON.stringify(command) : undefined,
  });
  async function read(query, status = 200, person = "comercial") {
    const response = await send(query, null, person);
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  }
  async function write(command, status = 200, person = "comercial", path = api) {
    const response = await send("", command, person, path);
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  }
  const query = "?" + new URLSearchParams({ conta: company });
  const detail = () => read(query);
  const change = (action, run, revision, rest = {}) => ({ action, run, revision, request: uuid(), ...rest });
  const record = await detail();
  assert(priorDeals.includes(record.row.previousDeal));
  assert(record.row.service);
  assert.equal(record.row.bucket, "review");
  assert.equal(record.row.eligible, false);
  assert.equal((await read("?grupo=review", 200, "vizitante")).rows.length, 0);
  await read(query, 404, "vizitante");
  const profile = {
    company, previousDeal: record.row.previousDeal, contact: record.contacts[0].id,
    ended: day, reason: "Projeto concluído", priority: "Alta", channels: ["E-mail"],
    permission: "authorized", evidence: "Autorização registrada na revisão de QA.",
  };
  const draft = {
    step: 3, companies: [company], program: { title: "Retomada P07", goal: "Retomar relacionamento",
      owner:"comercial", firstDay: day, steps: [
        { label: "Reaproximação", channel: "E-mail", message: "Olá, {nome}.", days: 1 },
        { label: "Convite", channel: "E-mail", message: "Podemos conversar?", days: 1 },
      ] },
  };
  async function saveDraft(input) {
    const id = uuid();
    const saved = await write({ action:"draft", id, revision:0, draft:input });
    return { id, revision:saved.revision };
  }
  const initial = await saveDraft(draft);
  await read("?rascunho=" + initial.id, 404, "ana");
  assert.equal((await read("?rascunho=" + initial.id)).draft.step, 3);
  const pending = await write({ action:"start", ...initial });
  assert(pending.results[0].error);
  const approve = { action:"profile", profile, revision:0, request:uuid() };
  assert.equal((await write(approve)).revision, 1);
  await write(approve);
  assert.equal((await detail()).row.bucket, "ready");
  const forbidden = await saveDraft({...draft,program:{...draft.program,steps:[{...draft.program.steps[0],channel:"WhatsApp"}]}});
  assert((await write({action:"start",...forbidden})).results[0].error);
  const runs = await Promise.all([write({action:"start",...initial}),write({action:"start",...initial})]);
  const run = runs[0].results[0].id;
  assert(run);
  assert.equal(runs[1].results[0].id, run);
  const agenda = (value = day, person) => read("?dia="+value+"&minha=1", 200, person);
  assert.equal((await agenda()).items.filter(x => x.id === run).length, 1);
  assert.equal((await agenda(day, "vizitante")).items.length, 0);
  const attempt = change("contact",run,1,{step:0,channel:"E-mail",happened:day,note:"Tentativa sem resposta",outcome:"Sem resposta",next:"",due:"",project:""});
  await Promise.all([write(attempt),write(attempt)]);
  let current = await detail();
  assert.equal(current.run.step, 1);
  assert.equal(current.run.due, nextDay);
  assert.equal(current.events.filter(item => item.outcome === "Sem resposta").length, 1);
  assert.equal((await agenda(nextDay)).items.filter(x => x.id === run).length, 1);
  await write(change("pause",run,2));
  assert.equal((await agenda(nextDay)).items.filter(x => x.id === run).length, 0);
  await write(change("resume",run,3,{due:day}));
  assert.equal((await agenda()).items.filter(x => x.id === run).length, 1);
  await write(change("contact",run,4,{step:1,channel:"Ligação",happened:day,note:"Cliente respondeu por telefone.",
    outcome:"Interesse recuperado",next:"Apresentar escopo",due:day,project:""}));
  current = await detail();
  assert.equal(current.run.status, "interested");
  assert.equal(current.row.bucket, "recovered");
  assert.equal((await agenda()).items.filter(x => x.id === run&&x.kind==="sequence").length, 0);
  assert.equal((await agenda()).items.filter(x => x.id === run&&x.kind==="manual").length, 1);
  await write(change("acknowledge",run,5));
  assert.equal((await agenda()).items.filter(x => x.id === run).length, 0);
  await write(change("link",run,6,{deal:"indisponível"}),409);
  assert.equal((await write(change("link",run,6,{deal:openDeal}))).deal,openDeal);
  assert.equal((await read("?oportunidade="+openDeal)).items[0].id,run);
  const other = await saveDraft(draft);
  const nextRun = (await write({action:"start",...other})).results[0].id;
  assert(nextRun && nextRun!==run);
  await write({ action:"profile", request:uuid(), revision:1, profile:{ ...profile,permission:"declined",evidence:"Contato solicitou a interrupção." } });
  assert.equal((await detail()).run.status,"canceled");
  assert.equal((await agenda(nextDay)).items.length,0);
  await write(change("contact",nextRun,1,{...attempt,run:nextRun,revision:1,request:uuid()}),409);
  await write({action:"profile",request:uuid(),revision:2,profile},404,"vizitante");
  console.log("P07 — elegibilidade por canal, escopo, rascunho, concorrência, pausa, retomada, resposta, vínculo e revogação verificados.");
}
