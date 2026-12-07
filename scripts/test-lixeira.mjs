import assert from "node:assert/strict";
import { checkIntegrations } from "./test-integracoes.mjs";

await checkIntegrations(async (_server, admin, publicationId, { db, request, editor, pauseGoogleCollection, bucket }) => {
  const origin = "http://127.0.0.1";
  const get = (path, identity = admin) => request(path, { headers: identity });
  const post = (path, payload, identity = admin, from = origin) => request(path, {
    method: "POST",
    headers: { ...identity, Origin: from, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  async function expect(response, status = 200) {
    const result = await response;
    assert.equal(result.status, status, await result.clone().text());
    return result.json();
  }
  const preview = ({ kind, scope, target }) => expect(get("/api/lixeira?" +
    new URLSearchParams({ tipo: kind, marca: scope, id: target })));
  const command = async (item, action) => {
    const { revision, entityVersion } = await preview(item);
    return { ...item, command: crypto.randomUUID(), revision, entityVersion, action };
  };
  const execute = (payload, status = 200) => expect(post("/api/lixeira", payload), status);
  const hub = (scope) => expect(get("/api/conteudo?marca=" + encodeURIComponent(scope)));
  const writeHub = async (brand, change, status = 200) => expect(post("/api/conteudo", {
    brand, id: crypto.randomUUID(), version: (await hub(brand)).version, change,
  }), status);

  const company = await db.prepare("SELECT id FROM crm_companies WHERE name='Conta QA'").first("id");
  const client = { kind: "client", scope: "", target: company };
  const brand = "conta:" + company;
  const author = admin["oai-authenticated-user-id"];
  await writeHub(brand, { kind: "activate" });
  const task = crypto.randomUUID();
  await expect(post("/api/execucao", { action: "create", id: task, company, owner: author, title: "Tarefa de teste",
    kind: "Campanha", due: "2026-12-05", estimate: 60 }), 201);
  const source = await db.prepare("SELECT * FROM performance_sources WHERE company=? AND credential IS NOT NULL LIMIT 1").bind(company).first();
  assert(source);
  const material = { kind: "material", scope: "eba", target: crypto.randomUUID() };
  const materialRoute = "/api/conteudo/biblioteca?marca=eba";
  const materialWrite = { id: material.target, title: "Material para Lixeira", version: 0, kind: "Estudo",
    profile: "", byline: "", url: "", note: "Uma referência de teste." };
  await expect(post(materialRoute, materialWrite), 201);
  const materialRecord = materialRoute + "&id=" + material.target;
  const media = "%PDF-1.7\nTeste de preservação\n";
  const objectKey = "fixture/lixeira.pdf";
  await bucket.put(objectKey, media);
  await db.prepare("UPDATE creative_materials SET data=json_set(data,'$.media',json(?)) WHERE brand='eba' AND id=? AND version=1")
    .bind(JSON.stringify({ key: objectKey, mime: "application/pdf", size: Buffer.byteLength(media), name: "lixeira.pdf" }), material.target).run();
  const draft = { id: "", title: "Pauta que usa material arquivado", brief: "Briefing de teste", channel: "Instagram", format: "Post",
    goal: "Editorial", stage: "Converter", owner: author, due: "2026-12-05", decision: "", radar: "",
    assets: [], reuse: "", plan: "Ver a referência preservada.", library: [{ id: material.target, version: 1 }] };
  const { id: draftId } = await writeHub("eba", { kind: "edition", edition: draft });
  const published = (await hub("eba")).publications.find(entry => entry.id === publicationId);
  const piece = { kind: "piece", scope: "eba", target: published.piece };
  const connected = { kind: "material", scope: brand, target: crypto.randomUUID() };
  await expect(post("/api/conteudo/biblioteca?marca=" + encodeURIComponent(brand), { ...materialWrite, id: connected.target }), 201);
  await execute(await command(connected, "archive"));

  assert.equal((await get("/api/lixeira", {})).status, 401);
  assert.deepEqual((await expect(get("/api/lixeira", editor))).entries, []);
  const archivePiece = await command(piece, "archive");
  assert.equal((await post("/api/lixeira", archivePiece, editor)).status, 404);
  assert.equal((await post("/api/lixeira", archivePiece, admin, "https://outra.example")).status, 403);
  const concurrent = await Promise.all([archivePiece, { ...archivePiece, command: crypto.randomUUID() }].map((payload) =>
    post("/api/lixeira", payload).then(response => response.status)));
  assert.deepEqual(concurrent.sort(), [200, 409]);
  const winner = await db.prepare("SELECT command FROM workspace_archived WHERE kind='piece' AND target=?").bind(piece.target).first("command");
  assert.deepEqual(await execute({ ...archivePiece, command: winner }), { revision: 1, archived: true });
  assert((await hub("eba")).archivedPieces.includes(piece.target));
  assert((await hub("eba")).publications.some(entry => entry.id === publicationId && entry.published));
  assert(!(await expect(get("/api/busca?q=Peça+de+teste"))).results.some(entry => entry.id === piece.target));
  await writeHub("eba", { kind: "workflow", piece: piece.target, action: "Comentar", note: "Depois da exclusão", proof: "" }, 409);
  await writeHub("eba", { kind: "results", correct: "", rows: [
    { goal: "Agendamento", externalId: "archive-test", date: published.published, source: "Agenda EBA", code: published.code, value: null },
  ] }, 409);
  await execute(await command(piece, "restore"));
  assert(!(await hub("eba")).archivedPieces.includes(piece.target));

  const job = crypto.randomUUID();
  await db.prepare(`INSERT INTO creative_jobs(id,brand,fingerprint,provider,month,member,reserved,state,input,created,updated)
    VALUES(?,'eba',?,'local','2026-12',?,0,'preparing',?,'2026-12-05','2026-12-05')`)
    .bind(job, job, author, JSON.stringify({ refs: [{ id: material.target, version: 1 }] })).run();
  const archiveMaterial = await command(material, "archive");
  await expect(post(materialRoute, { ...materialWrite, version: 1, note: "Atualizou antes de excluir." }));
  await execute(archiveMaterial, 409);
  const receipt = await command(material, "archive");
  await execute(receipt);
  assert.equal((await expect(get(materialRecord + "&versao=1"))).archived, true);
  assert.equal((await expect(get(materialRecord))).item.version, 2);
  const historicalFile = await get("/api/conteudo/biblioteca/midia?marca=eba&versao=1&id=" + material.target);
  assert.equal(historicalFile.status, 200);
  assert.equal(await historicalFile.text(), media);
  assert((await hub("eba")).editions.find(entry => entry.id === draftId).library.some(ref => ref.id === material.target));
  await writeHub("eba", { kind: "edition", edition: { ...draft, id: draftId, brief: "A referência histórica segue disponível." } });
  await writeHub("eba", { kind: "edition", edition: draft }, 409);
  assert(!(await expect(get(materialRoute + "&q=Material+para+Lixeira"))).items.some(entry => entry.id === material.target));
  assert.deepEqual((await expect(get(materialRoute + "&selecionado=" + material.target))).archived, [material.target]);
  await expect(post(materialRoute, { ...materialWrite, version: 2, note: "Tarde demais" }), 409);
  await expect(post("/api/conteudo/biblioteca/ia?marca=eba", { action: "estimar", input: {
    provider: "openai", operation: "analisar", refs: [{ id: material.target, version: 2 }], question: "",
  } }), 409);
  assert.equal(await db.prepare("SELECT state FROM creative_jobs WHERE id=?").bind(job).first("state"), "failed");
  await execute(await command(material, "restore"));
  assert.equal((await expect(get(materialRecord))).archived, false);
  assert.deepEqual(await execute(receipt), { revision: 1, archived: true });
  assert.equal((await expect(get(materialRecord))).archived, false);

  const archiveClient = await command(client, "archive");
  const gate = pauseGoogleCollection();
  const collecting = post("/api/performance", { action: "sync", source: source.id });
  try {
    const started = await Promise.race([gate.started.then(() => true), collecting.then(() => false)]);
    assert(started, "A coleta encerrou antes da exclusão.");

    await execute(archiveClient);
  } finally {
    gate.release();
  }
  await expect(collecting, 409);
  assert(!(await expect(get("/api/carteira"))).accounts.some(entry => entry.company === company));
  assert((await expect(get("/api/carteira?conta=" + company))).accounts.find(entry => entry.company === company).archivedAt);
  assert(!(await expect(get("/api/execucao"))).tasks.some(entry => entry.id === task));
  const historicalDelivery = await expect(get("/api/execucao?cliente=" + company));
  assert(historicalDelivery.readOnly && historicalDelivery.tasks.some(entry => entry.id === task));
  assert(!(await expect(get("/api/performance"))).accounts.some(entry => entry.id === company));
  assert((await expect(get("/api/performance?cliente=" + company))).readOnly);
  assert((await hub(brand)).brand.archivedAt);
  await writeHub(brand, { kind: "activate" }, 409);
  await execute(await command(connected, "restore"), 409);
  const after = await db.prepare("SELECT * FROM performance_sources WHERE id=?").bind(source.id).first();
  assert.notEqual(after.generation, source.generation);
  assert.equal(after.credential, source.credential);
  assert.equal(after.lock, "");
  assert.equal((await db.prepare("UPDATE performance_sources SET synced='old-job' WHERE id=? AND generation=?")
    .bind(source.id, source.generation).run()).meta.changes, 0);
  assert([404, 409].includes((await post("/api/performance", { action: "sync", source: source.id })).status));
  const listing = await expect(get("/api/lixeira?" + new URLSearchParams({ marca: brand })));
  assert.equal(listing.entries.find(entry => entry.target === connected.target).parentArchived, true);
  assert(listing.entries.some(entry => entry.target === company && entry.author));
  await execute(await command(client, "restore"));
  assert((await expect(get("/api/carteira"))).accounts.some(entry => entry.company === company && !entry.archivedAt));
  assert((await expect(get("/api/execucao"))).tasks.some(entry => entry.id === task));
  assert((await preview(connected)).archived);
  await execute(await command(connected, "restore"));
  assert(!(await preview(connected)).archived);
  assert.deepEqual((await db.prepare("SELECT action FROM workspace_lifecycle_events WHERE kind='client' AND target=? ORDER BY revision")
    .bind(company).all()).results.map(entry => entry.action), ["archive", "restore"]);
  console.log("Lixeira: autorização, revisões, concorrência, idempotência, histórico, pausa da coleta e restauração dos três tipos verificados.");
});
