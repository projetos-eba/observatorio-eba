import assert from "node:assert/strict";
import { build } from "esbuild";

async function verifyCohorts() {
  const bundle = await build({ entryPoints: ["app/crm/p06-model.ts"], bundle: true, write: false, format: "esm", platform: "node" });
  const { funnelConversions, conversionHealth } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
  const event = (deal, stage, revision, day = 2, kind = "Atualização") => ({
    id: deal + revision, deal, stage, revision, kind, at: "2026-12-0" + day + "T15:00:00Z", note: "Evidência", source: "Indicação",
  });
  const events = [
    event("regression", "Entrada", 1), event("regression", "Qualificação", 2), event("regression", "Entrada", 3),
    event("regression", "Qualificação", 4), event("regression", null, 5, 3, "Perda"),
    event("skip", "Entrada", 1), event("skip", "Diagnóstico", 2), event("pending", "Entrada", 1),
    event("lost", "Entrada", 1), event("lost", null, 2, 3, "Perda"),
    event("older", "Entrada", 1, 1), event("older", "Entrada", 2), event("older", "Qualificação", 3),
    event("late", "Entrada", 1), event("late", "Qualificação", 2, 5),
  ];
  const [first] = funnelConversions(events, "2026-12-02", "2026-12-03", "Indicação");
  assert.equal(first.advanced, 1);
  assert.equal(first.lost, 1);
  assert.equal(first.skipped, 1);
  assert.equal(first.pending, 2);
  assert.equal(first.rate, 50);
  assert.equal(first.median, .5);
  const rate = { target: 40, critical: 25 };
  assert.equal(conversionHealth({ ...first, rate: 24.99 }, rate), "Dados insuficientes para alerta crítico");
  assert.equal(conversionHealth({ ...first, advanced: 4, lost: 16, rate: 20 }, rate), "Crítico");
  assert.equal(conversionHealth({ ...first, rate: 25 }, rate), "Atenção");
  assert.equal(conversionHealth({ ...first, rate: 40 }, rate), "Saudável");
}

export async function checkCrmP06({ base, identity, day }) {
  await verifyCohorts();
  const call = async (path, status, {
    person = "comercial", body, method, raw, type = "application/json", retryInvalidPdf = false,
  } = {}) => {
    const request = {
      method: method || (body ? "POST" : "GET"),
      headers: { ...identity(person), origin: base, "content-type": type },
      body: body ? JSON.stringify(body) : raw,
    };
    let response = await fetch(base + path, request);
    // Wrangler can replace its local Worker while the invalid PDF request is in flight.
    // This fixture cannot write to R2, and its application response must still be 415.
    if (retryInvalidPdf && response.status === 503 && response.headers.get("Retry-After") === "0" &&
      (await response.clone().text()).startsWith("Your worker restarted mid-request.")) {
      await response.body?.cancel();
      response = await fetch(base + path, request);
    }
    assert.equal(response.status, status, path + " " + await response.clone().text());
    return type === "application/pdf" ? response : response.json();
  };
  const path = "/api/crm/p06";
  const deal = crypto.randomUUID(), requestId = crypto.randomUUID(), item = crypto.randomUUID();
  const doc = {
    step: 0,
    fields: { company: "Empresa P06 descartável", name: "Contato P06", email: "piloto-p06@example.test", phone: "", contact: "",
      source: "Prospecção", service: "Conteúdo", owner: "comercial", stage: "Entrada", proof: "", next: "", due: "", goal: "",
      proposalUrl: "", monthly: "1.000,00", once: "2.000,00" },
    details: { title: "Campanha P06 de validação", estimate: "3.000,00", closing: day, priority: "Alta", needs: [],
      objective: "", scenario: "", outcome: "", extra: "", payment: "", recurrence: "", deliveryTime: "", summary: "",
      notes: "", checklist: [{ id: item, label: "Enviar proposta comercial", checked: false, customized: false }],
      deliveries: {}, pdf: "", pdfName: "", pdfScope: "" },
  };
  const draft = (revision, change = doc, status = 200, person) =>
    call(path, status, { person, body: { action: "draft", value: { id: deal, revision, draft: change } } });
  assert.equal((await draft(0)).revision, 1);
  assert.equal((await draft(0)).revision, 1);
  await call(path + "?rascunho=" + deal, 404, { person: "atendimento" });
  assert(!(await call(path, 200, { person: "atendimento" })).drafts.some((row) => row.id === deal));
  assert(!(await call("/api/crm", 200)).deals.some((row) => row.id === deal));
  const file = crypto.randomUUID();
  const upload = path + "?" + new URLSearchParams({ id: deal, arquivo: file, nome: "Proposta.pdf" });
  await call(upload, 404, { method: "PUT", person: "atendimento", raw: "%PDF-1.7\n%%EOF", type: "application/pdf" });
  await call(upload, 415, { method: "PUT", raw: "fungo", type: "application/pdf", retryInvalidPdf: true });
  await call(upload, 201, { method: "PUT", raw: "%PDF-1.7\n%%EOF", type: "application/pdf" });
  doc.step = 3;
  doc.fields.next = "Confirmar briefing";
  doc.fields.due = day;
  Object.assign(doc.details, { needs: ["Produção de conteúdo"], objective: "Gerar demanda", scenario: "Demanda irregular", outcome: "Criar rotina editorial",
    pdf: file, pdfName: "Proposta.pdf", pdfScope: "Conteúdo" });
  assert.equal((await draft(1)).revision, 2);
  await draft(1, { ...doc, step: 2 }, 409);
  const loaded = await call(path + "?rascunho=" + deal, 200);
  assert.equal(loaded.draft.step, 3);
  const command = { deal, action: "create", revision: 0, requestId, draftRevision: 2, values: {} };
  assert.equal((await call("/api/crm", 201, { body: command })).id, deal);
  assert.equal((await call("/api/crm", 200, { body: command })).id, deal);
  await call(path + "?rascunho=" + deal, 404);
  await call(upload, 404, { person: "atendimento", type: "application/pdf" });
  const pdf = await call(upload, 200, { type: "application/pdf" });
  assert.match(pdf.headers.get("content-disposition"), /attachment/);
  const read = async () => (await call("/api/crm?ficha=" + deal, 200)).deals.find((row) => row.id === deal);
  const write = (action, revision, values, status = 200, details) =>
    call("/api/crm", status, { body: { deal, action, revision, requestId: crypto.randomUUID(), values, details } });
  assert.equal((await read()).details.title, doc.details.title);
  const search = await call("/api/busca?modo=global&tipo=deal&q=Campanha%20P06", 200);
  assert(search.groups.some((group) => group.items.some(({ id }) => id === deal)));
  await write("edit", 1, { stage: "Qualificação" }, 422);
  await write("edit", 1, { stage: "Proposta", proof: "Escopo e investimento apresentados. Cliente já havia concluído o diagnóstico fora do CRM." });
  await write("edit", 2, { stage: "Entrada", proof: "Retomada após alteração do comprador." });
  await write("edit", 3, { stage: "Qualificação", proof: "Cliente confirmou aderência e abertura." });
  await write("edit", 4, { stage: "Diagnóstico", proof: "Reunião de diagnóstico concluída." });
  await write("return", 5, { kind: "Reunião", note: "Revisão do cronograma.", due: day, next: "Reenviar versão",
    interaction: { happened: day, participants: [(await read()).contact], result: "Avançou", objection: "", task: false, project: "" } });
  const events = await call("/api/crm?historico=" + deal, 200);
  assert(events.entries.some((entry) => entry.commercialData?.result === "Avançou"));
  const saved = await read();
  await write("edit", saved.revision, {}, 200, { ...saved.details, checklist: [{ ...saved.details.checklist[0], checked: true }] });
  assert.equal((await read()).details.checklist[0].checked, true);
  await write("lost", saved.revision + 1, { reason: "Mudou a prioridade de investimento" });
  const reportUrl = path + "?" + new URLSearchParams({ funil: "", origem: "Prospecção", inicio: day, fim: day, transicao: "0" });
  const report = await call(reportUrl, 200);
  assert(report.metrics[0].evidence.some((entry) => entry.id === deal && entry.outcome === "advanced"));
  assert(!(await call(reportUrl, 200, { person: "atendimento" })).metrics[0].evidence.some((entry) => entry.id === deal));
  const goals = { origin: "Prospecção", from: day, end: day, version: 0, rates: report.goal.rates, idleDays: 10,
    entries: 10, proposals: 5, sales: 3, contracted: 500000 };
  await call(path, 403, { person: "atendimento", body: { action: "goals", value: goals } });
  assert.equal((await call(path, 200, { body: { action: "goals", value: goals } })).version, 1);
  assert.equal((await call(reportUrl, 200)).goal.idleDays, 10);
  const model = { scope: "Conteúdo", version: 0, labels: ["Plano de pauta"], model: "https://www.canva.com/design/example/edit", preview: "" };
  assert.equal((await call(path, 200, { body: { action: "template", value: model } })).version, 1);
  assert.equal((await call(path, 200)).templates.find((row) => row.scope === "Conteúdo").labels[0], "Plano de pauta");
  await call(path, 409, { body: { action: "template", value: model } });
  console.log("P06 — rascunho, retomada, escopo, PDF, critérios, histórico, metas e versões verificados em D1 e R2 locais.");
}
