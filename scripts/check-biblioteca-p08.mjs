import assert from "node:assert/strict";

export async function checkBibliotecaP08({
  call,
  origin,
  headers,
  reader,
  unscoped,
}) {
  const catalog = "/api/conteudo/biblioteca";
  const studies = catalog + "/estudo";
  const id = crypto.randomUUID(),
    project = crypto.randomUUID(),
    collection = crypto.randomUUID();
  const query = (path, params = {}) =>
    path + "?" + new URLSearchParams({ marca: "eba", ...params });
  async function request(
    path,
    {
      body,
      person = headers,
      method = body ? "POST" : "GET",
      status = 200,
    } = {},
  ) {
    const response = await call(path, {
      method,
      headers: {
        ...person,
        origin,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    assert.equal(
      response.status,
      status,
      path + " " + (await response.clone().text()),
    );
    return response.json();
  }
  const study = (body, params) => request(query(studies), { body, ...params });
  const listing = async (params) =>
    (await request(query(catalog, params))).items.filter(
      (item) => item.id === id,
    );
  const published = async (version = 1) =>
    (await request(query(catalog, { id, versao: version }))).item;
  const read = (version = 1, person = headers) =>
    request(query(studies, { id, versao: version }), { person });
  const draft = (data, revision = 0, base = 0, params) =>
    study({ action: "draft", id, base, revision, data }, params);
  const apply = (revision, base = 0, params) =>
    study({ action: "publish", id, base, revision }, params);

  await request("/api/projetos", {
    body: {
      action: "save",
      id: project,
      command: crypto.randomUUID(),
      revision: 0,
      activate: true,
      document: {
        title: "Projeto Biblioteca P08",
        objective: "Usar os estudos publicados",
        category: "Conteúdo",
        company: "",
        owner: "cf-access:editor",
        due: "",
        step: 0,
        members: [],
        deliveries: [],
      },
    },
  });
  const video = {
    id: crypto.randomUUID(),
    title: "Vídeo de referência P08",
    url: "https://youtu.be/abcdefghijk",
  };
  await request(query(catalog), {
    body: {
      ...video,
      version: 0,
      profile: "",
      kind: "Vídeo",
      note: "",
      byline: "",
    },
    status: 201,
  });
  const data = {
    title: "Transformar dúvidas de clientes em pautas",
    kind: "Estudo",
    profile: "",
    byline: "Equipe",
    topic: "Planejamento editorial",
    url: "https://example.test/fonte",
    related: [video.id],
    project,
    study: {
      blocks: [
        {
          id: "summary",
          kind: "summary",
          text: "Use perguntas recorrentes da audiência.",
        },
        {
          id: "explanation",
          kind: "explanation",
          text: "Sintetize objeções da audiência.",
        },
        {
          id: "practice",
          kind: "checklist",
          text: "",
          checks: [
            { id: "gather", label: "Colete perguntas" },
            { id: "group", label: "Agrupe por tema" },
          ],
        },
        {
          id: "proof",
          kind: "insight",
          evidence: "validated",
          text: "Validado via pauta de exemplo",
          url: "https://example.test/evidencia",
        },
      ],
      tags: ["Curadoria prática", "Objeções"],
      map: {
        nodes: [
          { id: "root", label: "Dúvidas" },
          { id: "child", label: "Pautas" },
        ],
        edges: [{ from: "root", to: "child", label: "Gera" }],
      },
      nodeDetails: { child: { text: "Avalie com a equipe." } },
    },
  };
  await draft({ ...data, title: "" });
  const draftUrl = query(studies, { id, rascunho: 1 });
  assert.equal((await request(draftUrl)).draft.revision, 1);
  assert.equal((await request(draftUrl, { person: reader })).draft, null);
  assert.equal((await listing({ q: id })).length, 0);
  await request(query(studies, { id, rascunho: 1 }), {
    person: unscoped,
    status: 404,
  });
  await draft(
    {
      ...data,
      study: {
        ...data.study,
        map: {
          ...data.study.map,
          edges: [{ from: "root", to: "inexistente" }],
        },
      },
    },
    1,
    0,
    { status: 400 },
  );
  assert.equal((await draft(data, 1)).revision, 2);
  assert.equal((await draft(data, 1)).revision, 2);
  await draft({ ...data, title: "Alteração perdida" }, 1, 0, { status: 409 });
  assert.deepEqual(await apply(2), { id, version: 1 });
  assert.deepEqual(await apply(2), { id, version: 1 });
  assert.equal((await request(draftUrl)).draft, null);
  const videoRef = { ...video, version: 1, kind: "external" };
  assert.deepEqual(
    (await request(query(catalog, { id }))).relatedVideo,
    videoRef,
  );
  await archive("archive", video.id);
  assert.equal((await request(query(catalog, { id }))).relatedVideo, undefined);
  await archive("restore", video.id);
  assert.deepEqual(
    (await request(query(catalog, { id }))).relatedVideo,
    videoRef,
  );
  assert.equal((await published()).url, data.url);
  assert.deepEqual((await published()).study.map, data.study.map);
  assert.equal((await listing({ q: "curadoria pratica" })).length, 1);
  assert.equal((await listing({ tema: "Planejamento editorial" })).length, 1);
  assert.equal((await listing({ projeto: project })).length, 1);
  await request(query(catalog, { projeto: project }), {
    person: reader,
    status: 404,
  });

  const item = { kind: "material", id, scope: "eba" };
  for (const command of [
    { action: "favorite", favorite: true },
    { action: "open" },
  ])
    await request("/api/atalhos", { body: { ...item, ...command } });
  for (const acesso of ["favoritos", "recentes"])
    assert.equal((await listing({ acesso })).length, 1);
  await study({ action: "later", id, on: true });
  await study({ action: "later", id, on: true });
  await study({
    action: "collection",
    id: collection,
    title: "Estudos para a equipe",
  });
  await study({ action: "collect", id, collection, on: true });
  await study(
    { action: "collect", id, collection, on: false },
    { person: reader, status: 404 },
  );
  assert.equal((await listing({ colecao: collection })).length, 1);
  assert.equal(
    (
      await request(query(catalog, { colecao: collection }), {
        person: reader,
      })
    ).total,
    0,
  );
  await study({
    action: "position",
    id,
    version: 1,
    position: { kind: "section", value: "explanation" },
    progress: 40,
  });
  await study(
    {
      action: "position",
      id,
      version: 1,
      position: { kind: "video", value: 10 },
      progress: 40,
    },
    { status: 400 },
  );
  await Promise.all(
    ["gather", "group"].map((check) =>
      study({ action: "check", id, version: 1, check, on: true }),
    ),
  );
  assert.deepEqual((await read()).checks, { gather: true, group: true });
  assert.equal((await read(1, reader)).later, false);
  assert.deepEqual((await listing({ acesso: "continuar" }))[0].position, {
    kind: "section",
    value: "explanation",
  });
  await study({ action: "complete", id, version: 1, on: true });
  assert.equal((await listing({ acesso: "continuar" })).length, 0);
  await study({ action: "complete", id, version: 1, on: false });

  await draft({ ...data, title: "Versão revisada" }, 0, 1);
  assert.deepEqual(await apply(1, 1), { id, version: 2 });
  await apply(2, 0, { status: 409 });
  assert.equal((await published()).title, data.title);
  assert.equal((await published(2)).title, "Versão revisada");
  assert.deepEqual(
    await study({ action: "restore", id, version: 1, head: 2 }),
    { id, version: 3 },
  );
  assert.equal((await published(3)).title, data.title);
  assert.deepEqual((await read(3)).checks, {});
  assert.equal((await read(3)).later, true);

  async function archive(action, target = id) {
    const url = "/api/lixeira";
    const { revision, entityVersion } = await request(
      query(url, { id: target, tipo: "material" }),
    );
    await request(url, {
      body: {
        kind: "material",
        target,
        scope: "eba",
        action,
        revision,
        entityVersion,
        command: crypto.randomUUID(),
      },
    });
  }
  await archive("archive");
  for (const params of [
    { acesso: "depois" },
    { colecao: collection },
    { projeto: project },
    { q: id },
  ])
    assert.equal((await listing(params)).length, 0);
  await request(query(studies, { id, versao: 3 }), { status: 409 });
  await archive("restore");
  assert.equal((await listing({ acesso: "depois" })).length, 1);
  assert.equal((await listing({ projeto: project })).length, 1);
  await study({
    action: "collection",
    id: collection,
    title: "Estudos revisados",
  });
  await study({
    action: "collection",
    id: collection,
    title: "Estudos revisados",
    archived: true,
  });
  assert.equal((await listing({ colecao: collection })).length, 0);
  console.log(
    "P08 — rascunho, revisão, projeto, busca, coleções, leitura e restauração verificados em D1 local.",
  );
}
