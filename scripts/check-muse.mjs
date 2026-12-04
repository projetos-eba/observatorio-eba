import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export async function checkMuse({ call, db, origin, headers, unscoped, scoped, spoofed }) {
  const api = "/api/knowledge";
  const settings = "/api/integracoes/muse";
  const library = "/api/conteudo/biblioteca";
  const post = (path, body, auth = headers, from = origin) => call(path, {
    method: "POST", headers: { ...auth, Origin: from, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const expect = async (response, code) => {
    assert.equal(response.status, code, await response.clone().text());
    return response.json();
  };

  await db.batch([
    db.prepare("INSERT INTO crm_members(id,name) VALUES ('cf-access:reader','Biblioteca')"),
    db.prepare("INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt) VALUES ('cf-access:reader','brand','eba','cf-access:editor',CURRENT_TIMESTAMP)"),
    ...[
      ["eba", "F08", "Tempestade de ideias", "https://example.com/metodo?utm_source=legado", "tempestade de ideias"],
      ["conta:outro", "OUTRO", "Material de outra marca", "https://example.com/outro", "material de outra marca"],
    ].map(([brand, id, title, url, search]) => db.prepare(`INSERT INTO creative_materials
      (brand,id,version,title,kind,profile,search,data,author,created) VALUES (?,?,1,?,'Formato','',?,?,'cf-access:editor',?)`)
      .bind(brand, id, title, search, JSON.stringify({ note: "Resumo original", url, byline: "", related: [], segments: [] }), "2026-11-10T12:00:00Z")),
  ]);

  const spec = await expect(await call(api + "/openapi.json"), 200);
  assert.equal(spec.servers[0].url, origin);
  assert.equal(spec.components.securitySchemes.MuseBearer.scheme, "bearer");
  assert.deepEqual(Object.keys(spec.paths).sort(), [api + "/import", api + "/search"]);
  const anonymous = await call(api + "/search", { headers: spoofed });
  assert.match(anonymous.headers.get("www-authenticate"), /^Bearer/);
  await expect(anonymous, 401);
  assert.equal((await call(settings, { headers: spoofed })).status, 403);
  await expect(await post(settings, { action: "create" }, unscoped), 403);
  await expect(await post(settings, { action: "create" }, headers, "https://example.com"), 403);
  const create = { action: "create" };
  const keys = await Promise.all([post(settings, create), post(settings, create)]);
  assert.deepEqual(keys.map((response) => response.status).sort(), [201, 409]);
  const keyResponse = keys.find((response) => response.status === 201);
  assert.equal(keyResponse.headers.get("cache-control"), "private, no-store");
  const { token } = await keyResponse.json();
  assert.match(token, /^eba_muse_[a-f0-9]{64}$/);
  const key = await db.prepare("SELECT id,digest,author FROM creative_muse_keys WHERE brand='eba'").first();
  assert.equal(key.digest, createHash("sha256").update(token).digest("hex"));
  assert.equal(key.author, "cf-access:editor");
  const auth = { Authorization: `Bearer ${token}`, ...spoofed };
  assert.equal((await call("/api/crm", { headers: auth })).status, 403);
  assert.equal((await call(library, { headers: auth })).status, 403);
  assert.equal((await call(settings, { headers: auth })).status, 403);
  assert.equal((await call(api + "/search/", { headers: auth })).status, 403);
  assert.equal((await call(api + "/search", { method: "POST", headers: auth })).status, 403);
  await expect(await call(api + "/search", { headers }), 401);
  await expect(await call(api + "/search?brand=conta:outro", { headers: auth }), 400);
  await expect(await call(api + "/search?limit=1&limit=2", { headers: auth }), 400);
  const search = async (query = "") => expect(await call(api + "/search" + query, { headers: auth }), 200);
  assert.deepEqual((await search()).items.map((item) => [item.id, item.status]), [["F08", "available"]]);

  const input = {
    title: "Método de revisão", category: "Produção criativa", originalSource: "https://example.com/revisao?edition=2&utm_medium=muse",
    quickSummary: "Como revisar uma pauta", didacticExplanation: "Comece pela hipótese e verifique a evidência.",
    mindMap: { nodes: [{ id: "pauta", label: "Pauta" }, { id: "hipotese", label: "Hipótese" }], edges: [{ from: "pauta", to: "hipotese", label: "contém" }] },
    steps: ["Leia a pauta."], examples: ["Roteiro para um vídeo curto."], practicalApplications: ["Revisão pré-gravação."],
    insights: ["Escolha uma hipótese por vez."], tags: ["Curadoria"], relatedMaterials: ["F08"],
  };
  const importMaterial = (payload) => post(api + "/import", payload, auth);
  for (const invalid of [
    { ...input, status: "approved" }, { ...input, originalSource: "http://example.com" },
    { ...input, originalSource: "https://user:password@example.com" }, { ...input, relatedMaterials: ["OUTRO"] },
    { ...input, mindMap: { nodes: input.mindMap.nodes, edges: [{ from: "pauta", to: "ausente" }] } },
    { ...input, mindMap: { nodes: [input.mindMap.nodes[0], input.mindMap.nodes[0]], edges: [] } },
  ]) await expect(await importMaterial(invalid), 400);
  await expect(await importMaterial({ ...input, didacticExplanation: "X".repeat(128 * 1024) }), 413);
  await expect(await call(api + "/import", { method: "POST", headers: auth, body: "{}" }), 415);
  await expect(await call(api + "/import", { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: "{" }), 400);
  assert.equal((await expect(await importMaterial({ ...input, title: "TEMPESTADE   de  ideias", originalSource: "https://example.com/metodo/#parte" }), 409)).id, "F08");

  const attempts = await Promise.all([
    importMaterial(input), importMaterial({ ...input, title: " METODO   de revisao ", originalSource: "https://EXAMPLE.COM/revisao/?edition=2#pauta" }),
  ]);
  assert.deepEqual(attempts.map((response) => response.status).sort(), [201, 409]);
  const { id, version, status } = await attempts.find((response) => response.status === 201).json();
  assert.equal(version, 1);
  assert.equal(status, "pending_review");
  assert.equal((await attempts.find((response) => response.status === 409).json()).id, id);
  const list = await search("?q=pre-gravacao&category=Produ%C3%A7%C3%A3o%20criativa&limit=1");
  assert.equal(list.items[0].id, id);
  assert.equal(list.items[0].status, "pending_review");
  assert.equal((await search("?limit=1")).next, true);
  assert.equal((await search("?limit=1&page=2")).items[0].id, "F08");
  assert.equal((await search("?id=OUTRO")).items.length, 0);

  const detail = async () => expect(await call(library + "?id=" + id, { headers }), 200);
  const imported = await detail();
  assert.equal(imported.canReview, true);
  for (const field of ["category", "mindMap", "steps", "examples", "practicalApplications", "insights", "tags", "didacticExplanation"])
    assert.deepEqual(imported.item.knowledge[field], input[field], field);
  assert.deepEqual(imported.item.related, ["F08"]);
  assert.equal((await expect(await call(library + "?disponiveis=1", { headers }), 200)).items.some((item) => item.id === id), false);
  await expect(await post(library + "/ia", {
    action: "estimar", input: { provider: "openai", operation: "analisar", refs: [{ id, version }], question: "" },
  }), 409);
  const review = { action: "revisar-muse", id, version };
  await expect(await post(library, review, scoped), 403);
  assert.equal((await post(library, review, auth)).status, 403);
  const edit = { id, version, title: "Título revisado", kind: "Estudo", profile: "EBA Web", byline: "Muse AI", url: imported.item.url, note: input.quickSummary };
  await expect(await post(library, edit), 200);
  const edited = (await detail()).item;
  assert.deepEqual(edited.knowledge, imported.item.knowledge);
  await expect(await post(library, review), 409);
  await expect(await post(library, { ...review, version: edited.version }), 200);
  assert.equal((await search("?id=" + id)).items[0].status, "approved");
  assert.equal((await detail()).item.knowledge.reviewedBy, "cf-access:editor");
  assert.equal((await expect(await importMaterial(input), 409)).id, id);

  const history = await expect(await call(settings, { headers }), 200);
  assert.deepEqual(Object.keys(history.key).sort(), ["created", "id"]);
  assert.equal(history.imports.length, 1);
  assert.equal(history.imports[0].status, "approved");
  assert.equal(history.imports[0].title, "Título revisado");
  await expect(await post(settings, { action: "revoke", id: key.id }), 200);
  await expect(await call(api + "/search", { headers: auth }), 401);
  await expect(await importMaterial({ ...input, title: "Após revogação" }), 401);
  const replacement = await expect(await post(settings, create), 201);
  assert.notEqual(replacement.token, token);
  await expect(await post(settings, { action: "revoke", id: key.id }), 409);
  assert.equal((await call(api + "/search", { headers: { Authorization: `Bearer ${replacement.token}` } })).status, 200);
  assert.equal((await expect(await call(settings, { headers }), 200)).imports.length, 1);
  console.log("Muse AI: OpenAPI, escopo, geração e revogação, validação, duplicidade concorrente, histórico, busca e revisão verificados.");
}
