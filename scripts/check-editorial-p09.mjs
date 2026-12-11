import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const quality = ["Gancho claro", "Legenda conferida", "CTA adequado", "Diretrizes de marca conferidas"];
const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
const path = "/api/conteudo?marca=eba";

async function body(response, status = 200) {
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  return data;
}

export async function checkEditorialP09({ call, origin, headers, admin, unscoped }) {
  const get = (who = headers) => call(path, { headers: who }).then(response => body(response));
  async function send(change, { who = headers, revision, id = randomUUID(), status = 200 } = {}) {
    const version = revision ?? (await get(who)).version;
    return body(await call(path, {
      method: "POST",
      headers: { ...who, Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ brand: "eba", id, version, change }),
    }), status);
  }

  const referenceId = randomUUID();
  const reference = await body(await call("/api/conteudo/biblioteca?marca=eba",{
    method:"POST",
    headers:{...headers,Origin:origin,"Content-Type":"application/json"},
    body:JSON.stringify({id:referenceId,version:0,title:"Roteiro reutilizável",url:"https://example.test/referencia",
      kind:"Artigo",profile:"",note:"Referência de validação editorial",byline:"Equipe"}),
  }),201);
  const id = randomUUID();
  const blockId = randomUUID();
  const production = {
    objective: "Autoridade", priority: "Alta", seconds: null, template: "Carrossel didático",
    caption: "", blocks: [], checklist: ["Preparar roteiro"], quality: [],
  };
  const fields = {
    title: "", brief: "", plan: "", owner: "cf-access:editor", due: localDay,
    channel: "Instagram", format: "Carrossel", goal: "Editorial", stage: "Posicionar",
    library: [{...reference,title:"Roteiro reutilizável",kind:"Artigo",profile:""}], reuse: "", measurement: "", decision: "", radar: "", assets: [], production,
  };
  const createDraft = { kind: "editorialDraft", draft: id, revision: 0, base: 0, step: 1, fields };
  const token = randomUUID();
  const first = await send(createDraft, { id: token });
  assert.equal((await send(createDraft, { id: token })).version, first.version);
  assert.equal((await get()).drafts.find(row => row.id === id).fields.due, localDay);
  assert.equal((await get()).drafts.find(row => row.id === id).step, 1);
  assert.equal((await get(admin)).drafts.some(row => row.id === id), false);
  assert.equal((await call(path, { headers: unscoped })).status, 404);
  await send({ ...createDraft, step: 2 }, { status: 409 });

  const completed = {
    ...fields, title: "Pauta P09 com trilha de evidência", brief: "Uma ideia para demonstrar o fluxo editorial.", plan: "Conferir alcance em 30 dias.",
  };
  const update = await send({ ...createDraft, fields: completed, revision: first.version, step: 3 });
  const create = await send({
    kind: "edition", draft: { id, revision: update.version }, edition: { ...completed, id: "" },
  });
  const state = await get();
  assert.equal(state.drafts.some(row => row.id === id), false);
  assert.equal(state.pieces.find(row => row.id === id).status, "Pauta");
  assert.equal(state.editions.find(row => row.id === id).due, localDay);
  await send({ kind: "workflow", piece: id, editionVersion: create.version, action: "Aprovar", note: "", proof: "Revisado" }, { status: 400 });
  await send({ kind: "workflow", piece: id, editionVersion: create.version, action: "Produzir", note: "", proof: "" });
  await send({ kind: "workflow", piece: id, editionVersion: create.version, action: "Enviar para revisão", note: "", proof: "" }, { status: 400 });

  const asset = randomUUID();
  await send({ kind: "asset", asset: {
    id: "", title: "Guia visual", kind: "Identidade", owner: fields.owner, rights: "Licença de teste",
    recommendedUse: "Marca em fundo escuro", channels: [fields.channel], expires: "", url: "https://example.test/brand", file: null,
  } }, { id: asset });
  const pending = (await get()).assets.find(row => row.id === asset);
  const productionReady = {
    ...production, caption: "Legenda de teste", blocks: [{ id: blockId, title: "Capa", text: "Roteiro para a peça." }], quality,
  };
  const draftRevision = await send({
    ...createDraft, base: create.version, step: 3, fields: { ...completed, production: productionReady },
  });
  const ready = { ...completed, production: productionReady, id };
  await send({
    kind: "edition", draft: { id, revision: draftRevision.version }, sendForReview: true,
    edition: { ...ready, assets: [{ id: asset, version: pending.version }] },
  }, { status: 400 });
  const approvedAsset = await send({ kind: "assetApprove", asset: { id: asset, version: pending.version }, proof: "Aprovado para este canal" });
  const review = await send({
    kind: "edition", draft: { id, revision: draftRevision.version }, sendForReview: true,
    edition: { ...ready, assets: [{ id: asset, version: approvedAsset.version }] },
  });
  await send({ kind: "workflow", piece: id, editionVersion: create.version, action: "Aprovar", note: "", proof: "Versão antiga" }, { status: 409 });
  await send({ kind: "workflow", piece: id, editionVersion: review.version, action: "Solicitar ajustes", note: "Ajustar o fechamento", proof: "" });
  await send({ kind: "workflow", piece: id, editionVersion: review.version, action: "Enviar para revisão", note: "", proof: "" });
  await send({ kind: "workflow", piece: id, editionVersion: review.version, action: "Aprovar", note: "", proof: "Checklist conferido" });
  const prepared = await send({ kind: "prepare", piece: id, destination: "Canal", target: "https://example.test/pauta", message: "" });
  await send({ kind: "publish", publication: prepared.id, date: localDay, reference: "https://example.test/publicada" });

  const measured = { kind: "editorialMeasurement", publication: prepared.id, indicator: "Alcance", start: localDay, end: localDay, value: 123, source: "Painel do canal" };
  await send({ ...measured, start: "2000-01-01" }, { status: 400 });
  const result = await send(measured);
  await send(measured, { status: 409 });
  await send({ kind: "editorialGuide", done: [0, 1, 2, 2] });
  const finished = await get();
  assert.deepEqual(finished.guideProgress, [0, 1, 2]);
  assert.deepEqual((await get(admin)).guideProgress, []);
  const publishedEdition=finished.publications.find(row => row.id === prepared.id).edition;
  assert.equal(publishedEdition,review.version);
  assert.deepEqual(finished.editions.find(row=>row.id===id && row.version===publishedEdition).library,fields.library);
  assert.equal(finished.measurements.find(row => row.id === result.id).publication, prepared.id);

  const reused = await send({ kind: "edition", edition: { ...completed, id: "", measurement: result.id } });
  const lineage = (await get()).editions.find(row => row.id === reused.id);
  assert.equal(lineage.parent, id);
  assert.equal(lineage.originPublication, prepared.id);
  assert.equal(lineage.originMeasurement, result.id);
  console.log("P09 — rascunhos, isolamento, revisões, ativos, publicação, medição e reuso conferidos no D1 local.");
}
