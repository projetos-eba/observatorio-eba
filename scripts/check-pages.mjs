import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { Miniflare, Response } from "miniflare";
import { checkBibliotecaP08 } from "./check-biblioteca-p08.mjs";
import { checkCarteiraP10 } from "./check-carteira-p10.mjs";
import { checkEditorialP09 } from "./check-editorial-p09.mjs";
import { checkProjects } from "./check-projetos.mjs";
import { checkRecovery } from "./check-recovery.mjs";
import { checkMuse } from "./check-muse.mjs";
import { checkPersonalSpace } from "./check-meu-espaco.mjs";

const origin = "https://hub.ebaagencia.com";
const clientScriptPath = /^\/_next\/static\/chunks\/[\w.-]+\.js$/;
const issuer = "https://eba-test.cloudflareaccess.com";
const audience = "eba-pages-test";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), alg: "RS256", kid: "test" };
const now = Math.floor(Date.now() / 1000);
const validClaims = { iss: issuer, aud: [audience], exp: now + 300, sub: "editor", email: "editor@example.com" };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function signToken(claims = validClaims) {
  const payload = `${encode({ alg: "RS256", kid: jwk.kid })}.${encode(claims)}`;
  return `${payload}.${sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url")}`;
}

const dist = resolve(process.argv[2] ?? "dist/pages");
const worker = resolve(dist, "_worker.js");
const advancedDirectory = (await stat(worker)).isDirectory();
const moduleRoot = advancedDirectory ? worker : dist;
const modules = advancedDirectory
  ? ["index.js", ...(await readdir(moduleRoot, { recursive: true })).filter((path) => /\.(?:mjs|js)$/.test(path) && path !== "index.js")]
  : ["_worker.js"];
const runtime = new Miniflare({
  modulesRoot: moduleRoot,
  modules: modules.map((path) => ({ type: "ESModule", path: resolve(moduleRoot, path) })),
  compatibilityDate: "2026-05-15",
  compatibilityFlags: ["nodejs_compat"],
  bindings: { EBA_ACCESS_ISSUER: issuer, EBA_ACCESS_AUDIENCE: audience, EBA_TRASH_ENABLED: "1" },
  d1Databases: ["DB"],
  r2Buckets: ["BUCKET"],
  outboundService(request) {
    assert.equal(request.url, `${issuer}/cdn-cgi/access/certs`);
    return Response.json({ keys: [jwk] });
  },
  serviceBindings: {
    async ASSETS(request) {
      const path = new URL(request.url).pathname;
      if (clientScriptPath.test(path)) {
        try {
          const body = await readFile(resolve(dist, path.slice(1)), "utf8");
          return new Response(body, { headers: { "content-type": "text/javascript" } });
        } catch (error) {
          if (error.code === "ENOENT") return new Response(null, { status: 404 });
          throw error;
        }
      }
      assert(["/eba-theme.css", "/platforms/instagram.svg", "/platforms/meta.svg", "/platforms/whatsapp.svg"].includes(path));
      return new Response(await readFile(resolve(dist, path.slice(1)), "utf8"));
    },
  },
});

try {
  const db = await runtime.getD1Database("DB");
  const migrations = (await readdir("drizzle")).filter((name) => name.endsWith(".sql")).sort();
  for (const migration of migrations) {
    const sql = await readFile(resolve("drizzle", migration), "utf8");
    const statements = sql.split("--> statement-breakpoint").map((query) => query.trim()).filter(Boolean);
    await db.batch(statements.map((query) => db.prepare(query)));
  }
  await db.batch([
    db.prepare("INSERT INTO crm_members(id,name) VALUES ('cf-access:editor','editor@example.com')"),
    db.prepare("INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt) VALUES ('cf-access:editor','admin','','cf-access:editor',CURRENT_TIMESTAMP)"),
  ]);
  const call = (path, init) => runtime.dispatchFetch(`${origin}${path}`, init);
  const spoofed = { "oai-authenticated-user-id": "forjado", "oai-authenticated-user-email": "forjado@example.com" };
  const token = signToken();
  const [header, payload, signature] = token.split(".");
  const forged = `${header}.${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;

  assert.equal((await call("/api/store", { headers: spoofed })).status, 403);
  for (const invalid of [forged, signToken({ ...validClaims, exp: now - 1 }), signToken({ ...validClaims, aud: ["wrong"] })]) {
    assert.equal((await call("/api/crm", { headers: { "Cf-Access-Jwt-Assertion": invalid } })).status, 403);
  }

  const alias = await runtime.dispatchFetch("https://observatorio-eba.pages.dev/conteudo", { redirect: "manual" });
  assert.equal(alias.status, 302);
  assert.equal(alias.headers.get("location"), `${origin}/conteudo`);
  assert.equal((await runtime.dispatchFetch("https://observatorio-eba.pages.dev/api/store", { method: "PUT" })).status, 403);
  const headers = { ...spoofed, "Cf-Access-Jwt-Assertion": token };
  assert.equal((await call("/eba-theme.css", { headers })).status, 200);
  for (const icon of ["instagram", "meta", "whatsapp"]) {
    const response = await call("/platforms/" + icon + ".svg", { headers });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /<svg /);
  }
  const modulePreloads = new Map();
  for (const path of ["/", "/caixa-de-entrada", "/anotacoes", "/radar", "/radar/fontes", "/execucao", "/performance", "/experimentos", "/api/busca",
    "/lixeira", "/api/lixeira", "/configuracoes", "/api/configuracoes", "/api/configuracoes/modelos", "/api/execucao", "/api/integracoes/google/configuracao", "/api/performance", "/api/experimentos", "/api/sources", "/api/visao-geral", "/crm", "/carteira", "/conteudo", "/integracoes", "/api/store", "/api/crm", "/api/carteira", "/api/conteudo", "/api/integracoes"]) {
    const response = await call(path, { headers });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("cache-control"), "private, no-store", path);
    const body = await response.text();
    if (response.headers.get("content-type")?.includes("text/html")) {
      for (const [tag] of body.matchAll(/<link\b[^>]*>/gi)) {
        if (!/\srel=["']modulepreload["']/i.test(tag)) continue;
        const href = tag.match(/\shref=["']([^"']+)["']/i)?.[1];
        if (href && clientScriptPath.test(href) && !modulePreloads.has(href)) modulePreloads.set(href, path);
      }
    }
  }
  assert(modulePreloads.size > 0, "Nenhum preload JavaScript encontrado nas páginas do HUB");
  for (const [href, path] of modulePreloads) {
    const message = `${path} anuncia ${href} no HTML`;
    const response = await call(href, { headers });
    assert.equal(response.status, 200, message);
    assert.match(response.headers.get("content-type") ?? "", /javascript/, message);
    assert((await response.text()).length > 0, message);
  }
  console.log(`Pages: ${modulePreloads.size} preloads JavaScript conferidos no artefato.`);
  const trash = await call("/api/lixeira", { headers });
  assert.equal(trash.status, 200);
  assert.equal((await trash.json()).enabled, true);
  const blockedTrash = await call("/api/lixeira", {
    method: "POST", headers: { ...headers, Origin: origin, "Content-Type": "application/json" }, body: "{}",
  });
  assert.equal(blockedTrash.status, 400);
  assert.deepEqual(await db.prepare("SELECT id, name FROM crm_members WHERE id='cf-access:editor'").first(), {
    id: "cf-access:editor", name: "editor@example.com",
  });
  const store = (collection, id, data) => call("/api/store", {
    method: "PUT", headers: { ...headers, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ collection, id, data, revision: 0 }),
  });
  assert.equal((await store("settings", "weekly-goal", { value: "8" })).status, 400);
  assert.equal((await store("records", "radar-invalido", { title: "Inválido" })).status, 400);
  assert.equal((await store("tests", "teste-invalido", { title: "Datas invertidas", status: "Concluído", startDate: "2026-11-10", endDate: "2026-11-09" })).status, 400);
  assert.equal((await store("insights", "insight-invalido", { title: "Insight", date: "2026-11-10", text: "Conteúdo", destination: "Outra coisa" })).status, 400);
  const saved = await store("records", "caso-radar", {
    title: "MENSURAÇÃO ÚNICA EBA", date: "2026-11-19", sourceDate: "2026-11-18",
    stage: "Converter", impact: "Alto", priority: "Alta", status: "Analisado", niches: ["Advocacia"],
  });
  assert.equal(saved.status, 201, await saved.clone().text());
  assert.equal((await saved.json()).data.history[0].author, "cf-access:editor");
  await db.batch(Array.from({ length: 21 }, (_, i) => db.prepare(
    "INSERT INTO store_entries(collection,id,data,revision) VALUES ('records',?,?,1)",
  ).bind("caso-" + i, JSON.stringify({ title: "Mensuração única EBA", date: "2026-11-19", sourceDate: "2026-11-18", status:"Analisado", impact: "Alto", niches:["Advocacia"] }))));
  const query = "/api/store?historico=1&q=mensuracao%20unica&impact=Alto&niche=Advocacia&from=2026-11-18&to=2026-11-18";
  const page = await call(query, { headers });
  assert.equal(page.status, 200, await page.clone().text());
  const found = await page.json();
  assert.equal(found.total, 22);
  assert.equal(found.entries.length, 20);
  assert(found.next);
  assert.equal((await (await call(query + "&pagina=2", { headers })).json()).entries.length, 2);
  const unscoped = { "Cf-Access-Jwt-Assertion": signToken({ ...validClaims, sub: "no-scope", email: "no-scope@example.com" }) };
  for (const path of ["/api/store", "/api/integracoes", "/api/conteudo"]) {
    assert.equal((await call(path, { headers: unscoped })).status, 403, path);
  }
  const scoped = { "Cf-Access-Jwt-Assertion": signToken({ ...validClaims, sub: "reader", email: "reader@example.com" }) };
  await checkMuse({ call, db, origin, headers, unscoped, scoped, spoofed });
  const libraryPath = "/api/conteudo/biblioteca";
  const library = (params = {}, init = { headers }) => call(
    libraryPath + "?" + new URLSearchParams({ marca: "eba", ...params }), init,
  );
  assert.equal((await library({}, { headers: spoofed })).status, 403);
  assert.equal((await library({ id: "estudo-teste" }, { headers: unscoped })).status, 404);
  const submitMaterial = (material, source = origin) => library({}, {
    method: "POST",
    headers: { ...headers, Origin: source, "Content-Type": "application/json" },
    body: JSON.stringify(material),
  });
  const example = {
    id: "estudo-teste",
    version: 0,
    title: "Uma abertura por vez",
    kind: "Estudo",
    profile: "",
    byline: "EBA",
    topic: "Teste e retenção",
    note: "Compare o mesmo vídeo com duas aberturas.",
    url: "",
    segments: [{ text: "Mantenha as cenas iguais.", anchor: "passos" }],
    related: [],
  };
  assert.equal((await submitMaterial(example, "https://other.example")).status, 403);
  const savedMaterial = await submitMaterial(example);
  assert.equal(savedMaterial.status, 201, await savedMaterial.clone().text());
  assert.equal((await savedMaterial.json()).version, 1);
  const details = await library({ id: example.id, versao: 1 });
  assert.equal(details.status, 200);
  assert.equal((await details.json()).item.segments[0].anchor, "passos");
  assert.equal((await (await library({ tema: "Roteiros" })).json()).total, 0);
  assert.equal((await (await library({ tema: example.topic, q: "aberturas" })).json()).total, 1);
  const secondVersion = await submitMaterial({ ...example, version: 1, topic: undefined, note: "Nova versão." });
  assert.equal(secondVersion.status, 200, await secondVersion.clone().text());
  assert.equal((await (await library({ id: example.id })).json()).item.topic, example.topic);
  assert.equal((await (await library({ id: example.id, versao: 1 })).json()).item.note, example.note);
  const peer = {"Cf-Access-Jwt-Assertion":signToken({...validClaims,sub:"peer",email:"peer@example.com"})};
  const admin = {"Cf-Access-Jwt-Assertion":signToken({...validClaims,sub:"other-admin",email:"other-admin@example.com"})};
  await db.batch([
    db.prepare("INSERT INTO crm_members(id,name) VALUES ('cf-access:peer','peer@example.com'),('cf-access:other-admin','other-admin@example.com')"),
    db.prepare("INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt) VALUES ('cf-access:other-admin','admin','','cf-access:editor',CURRENT_TIMESTAMP)"),
  ]);
  await checkPersonalSpace({call,db,headers,origin,peer,admin,bucket:await runtime.getR2Bucket("BUCKET")});
  await checkRecovery({call,db,headers,origin,peer,admin,material:example});
  await checkBibliotecaP08({call,origin,headers,reader:scoped,unscoped});
  await checkEditorialP09({call,origin,headers,admin,unscoped});
  await checkProjects({call,db,headers,origin,peer,unscoped,admin,material:example});
  await checkCarteiraP10({call,db,origin,headers,peer,unscoped,admin});
  console.log("Pages: rotas, assets, migrações, permissões, validação por coleção, autoria e busca paginada verificadas.");
} finally {
  await runtime.dispose();
}
