import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

const entry = `
import {processOne} from "./worker/biblioteca/queue";
import {encrypt} from "./app/integracoes/vault";
export default {async fetch(req,env){
 if(new URL(req.url).pathname==="/setup"){
   for(const provider of ["openai","claude"])await env.DB.prepare("INSERT INTO creative_providers(provider,enabled,secret,monthlyCents,updated,updatedBy) VALUES(?,1,?,1000,'today','teste')").bind(provider,await encrypt("chave-simulada","biblioteca:"+provider)).run();
   return Response.json({ok:true});
 }
 return Response.json({processed:await processOne(env)});
}};`;
const bundle = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "neutral",
  external: ["cloudflare:*", "node:*"],
  conditions: ["workerd", "browser", "module"],
  write: false,
  logLevel: "silent",
});
let calls = 0,
  refuse = false,
  invalid = false;
const mf = new Miniflare({
  modules: true,
  script: bundle.outputFiles[0].text,
  compatibilityDate: "2026-05-15",
  compatibilityFlags: ["nodejs_compat"],
  d1Databases: ["DB"],
  r2Buckets: ["BUCKET"],
  bindings: { EBA_INTEGRATION_KEY: "a".repeat(64) },
  outboundService: async (req) => {
    if (new URL(req.url).hostname === "127.0.0.1")
      return Response.json({
        segments: [{ text: "Texto da página", page: 1 }],
        frames: [],
      });
    calls++;
    if (refuse) return Response.json({ error: "limite" }, { status: 429 });
    const body = JSON.stringify({
      summary: "Resumo",
      limits: "Trecho",
      observations: [
        { text: "Primeiro quadro", citation: invalid ? "desconhecido" : "R1" },
      ],
      proposals: [],
    });
    return Response.json({
      output: [{ content: [{ type: "output_text", text: body }] }],
      content: [{ type: "text", text: body }],
      usage: { input_tokens: 250, output_tokens: 80 },
    });
  },
});
try {
  const db = await mf.getD1Database("DB");
  for (const statement of (
    await readFile("drizzle/0015_biblioteca_criativa.sql", "utf8")
  )
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter(Boolean))
    await db.prepare(statement).run();
  const t = new Date().toISOString(),
    month = t.slice(0, 7);
  const info = {
    note: "Dúvida do público",
    byline: "Equipe",
    url: "https://example.org/artigo",
    related: [],
    segments: [],
  };
  await db
    .prepare(
      "INSERT INTO creative_materials VALUES('eba','F01',1,'Artigo','Artigo','','teste',?,'editor',?)",
    )
    .bind(JSON.stringify(info), t)
    .run();
  async function enqueue(provider, op = "analisar") {
    const id = crypto.randomUUID(),
      input = {
        provider,
        operation: op,
        refs: [{ id: "F01", version: 1 }],
        question: "Como abordar?",
        start: 0,
        end: 30,
        firstPage: 1,
        lastPage: 1,
        guides: [],
      };
    await db
      .prepare(
        "INSERT INTO creative_jobs(id,brand,fingerprint,provider,month,member,reserved,state,input,created,updated) VALUES(?,'eba',?,?,?,'editor',12,'queued',?,?,?)",
      )
      .bind(id, id, provider, month, JSON.stringify(input), t, t)
      .run();
    return id;
  }
  async function tick() {
    const r = await mf.dispatchFetch("http://local/tick");
    assert.equal(r.status, 200, await r.clone().text());
    return r.json();
  }
  async function read(id) {
    return db
      .prepare("SELECT * FROM creative_jobs WHERE id=?")
      .bind(id)
      .first();
  }
  assert.equal((await mf.dispatchFetch("http://local/setup")).status, 200);
  for (const provider of ["openai", "claude"]) {
    const id = await enqueue(provider),
      before = calls;
    await Promise.all([tick(), tick()]);
    const job = await read(id);
    assert.equal(job.state, "done", job.output);
    assert.ok(job.charged > 0);
    assert.equal(calls - before, 1);
  }
  refuse = true;
  const rejected = await enqueue("openai");
  await tick();
  assert.equal((await read(rejected)).state, "failed");
  refuse = false;
  invalid = true;
  const uncertain = await enqueue("openai");
  await tick();
  assert.equal((await read(uncertain)).state, "review");
  assert.equal((await tick()).processed, false);
  invalid = false;
  const local = await enqueue("local", "capturar");
  await tick();
  assert.equal((await read(local)).state, "done");
  const saved = await db
    .prepare("SELECT data FROM creative_materials WHERE version=2 AND id='F01'")
    .first();
  assert.equal(JSON.parse(saved.data).segments[0].page, 1);
  console.log(
    "Fila D1 · consumidores concorrentes, dois provedores simulados, recusa, conciliação e captura sem IA OK.",
  );
} finally {
  await mf.dispose();
}
