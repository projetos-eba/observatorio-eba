import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
export async function checkBiblioteca(base) {
  const url = base + "/api/conteudo/biblioteca";
  const headers = {
    "oai-authenticated-user-id": "ana",
    "oai-authenticated-user-email": "ana@example.test",
    origin: base,
  };
  const get = (path, more = {}) =>
    fetch(url + path, { headers: { ...headers, ...more } });
  const post = (path, body) =>
    fetch(url + path, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  async function ok(r, code = 200) {
    assert.equal(r.status, code, await r.clone().text());
    return r.json();
  }
  const id = crypto.randomUUID();
  const form = {
    id,
    version: 0,
    title: "Referência de retenção",
    kind: "Estudo",
    profile: "Antonio",
    note: "Primeiro quadro",
    url: "",
    byline: "Equipe",
    segments: [{ text: "Mudança de cena", second: 28 }],
  };
  await ok(await post("?marca=eba", form), 201);
  await ok(await post("?marca=eba", form), 201);
  assert.equal(
    (await ok(await get("?q=retencao"))).items.filter((x) => x.id === id)
      .length,
    1,
  );
  assert.equal(
    (await get("?id=" + id, { "oai-authenticated-user-id": "sem-marca" }))
      .status,
    404,
  );
  const edit = {
    ...form,
    segments: undefined,
    version: 1,
    note: "Novo recorte",
    appendSegment: { text: "Outra cena", second: 42 },
  };
  await ok(await post("", edit));
  await ok(await post("", edit));
  assert.deepEqual((await ok(await get("?id=" + id))).item.segments, [
    ...form.segments,
    edit.appendSegment,
  ]);
  assert.equal(
    (await post("", { ...form, version: 1, note: "Recorte concorrente" }))
      .status,
    409,
  );
  assert.equal(
    (await ok(await get("?id=" + id + "&versao=1"))).item.note,
    "Primeiro quadro",
  );
  const open = await fetch(base + "/api/conteudo?marca=eba", { headers }).then(
    (r) => r.json(),
  );
  const cmd = {
    id: crypto.randomUUID(),
    brand: "eba",
    version: open.version,
    change: {
      kind: "edition",
      edition: {
        id: "",
        title: "Briefing editorial",
        brief: "Teste de retenção",
        channel: "Instagram",
        format: "Vídeo",
        goal: "Editorial",
        stage: "Posicionar",
        owner: "ana",
        due: "2027-01-15",
        decision: "",
        radar: "",
        assets: [],
        reuse: "",
        plan: "Acompanhar primeiras 24 horas",
        library: [{ id, version: 1 }],
      },
    },
  };
  const update = () =>
    fetch(base + "/api/conteudo", {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(cmd),
    });
  await ok(await update());
  await ok(await update());
  assert.equal((await ok(await get("?id=" + id + "&versao=1"))).uses.length, 1);
  const input = {
    provider: "openai",
    refs: [{ id, version: 2 }],
    operation: "combinar",
    question: "Como abrir o vídeo?",
  };
  const quote = await ok(await post("/ia", { action: "estimar", input }));
  assert.equal(quote.enabled, false);
  assert.ok(quote.reserved > 0);
  assert.equal((await post("/ia", { action: "executar", input })).status, 409);
  const upload = crypto.randomUUID(),
    pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = await pdf.save(),
    start = {
      action: "start",
      id: upload,
      mime: "application/pdf",
      name: "Origem.pdf",
      size: bytes.length,
    };
  await ok(await post("/envio", start));
  const part = await fetch(url + "/envio?id=" + upload + "&parte=1", {
    method: "PUT",
    headers,
    body: bytes,
  });
  await ok(part);
  assert.deepEqual((await ok(await post("/envio", start))).parts, [1]);
  await ok(await post("/envio", { action: "complete", id: upload }));
  assert.equal((await ok(await post("/envio", start))).ready, true);
  const attachment = await ok(
    await post("", { ...form, id: crypto.randomUUID(), kind: "PDF", upload }),
    201,
  );
  const media = "/midia?id=" + attachment.id + "&versao=1";
  const partial = await get(media, { range: "bytes=0-3" });
  assert.equal(partial.status, 206);
  assert.equal(await partial.text(), "%PDF");
  assert.equal(
    (await get(media, { range: "bytes=" + bytes.length + "-" })).status,
    416,
  );
  assert.equal(
    (await get(media, { "oai-authenticated-user-id": "sem-marca" })).status,
    404,
  );
  console.log(
    "Biblioteca · escopos, revisão, briefing, medição editorial, orçamento, retomada e mídia privada OK.",
  );
}
