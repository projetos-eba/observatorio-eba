import { z } from "zod";
import { radarSeed } from "../../lib/radar-seed";
import { radarId } from "../../lib/radar-store";
import { fingerprint } from "../../lib/fingerprint";
import { folded } from "../../lib/sql-search";
import { today, normalize } from "../crm/model";
import { accountScope, type WorkspaceSession } from "../crm/session";
import { activeClient, activeItem, itemArchived } from "../lixeira/server";
import { activeMaterial, saveMaterial } from "../conteudo/biblioteca/server";
import { experimentAccess } from "../projetos/access";
import { resolveRecord } from "../workspace/records.server";
import type { Experiment } from "../experimentos/model";
import { destinations, experimentHref, externalHref, insightHref, materialHref, signalHref,
  type Origin, type OriginLink, type RadarInsight, type RadarSignal } from "./flow-model";

export class RadarError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const title = z.string().trim().min(1).max(240);
export const bodyText = z.string().trim().min(1).max(12000);
export const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
const sourceScope = z.string().max(240);
export const originSchema = z.union([
  z.object({ kind: z.enum(["signal","experiment"]), id: radarId, version: revision }).strict(),
  z.object({ kind: z.enum(["note","material","decision","minute"]), id: radarId, scope: sourceScope, version: revision }).strict(),
]);

const sourcesSql = `WITH analysis AS (
  SELECT id,data,revision,0 example FROM store_entries WHERE collection='records'
  UNION ALL SELECT json_extract(j.value,'$.id'),j.value,0,1 FROM json_each(?) j WHERE NOT EXISTS(
    SELECT 1 FROM store_entries s WHERE s.collection='records' AND s.id=json_extract(j.value,'$.id'))
), collected AS (
  SELECT r.*,row_number() OVER(PARTITION BY r.groupId ORDER BY r.relevance DESC,r.sourceDate DESC,r.id) rank
  FROM radar_news r
), feed AS MATERIALIZED (
  SELECT a.id,a.data,a.revision,a.example,
    json_extract(a.data,'$.title') title,json_extract(a.data,'$.source') source,
    coalesce(nullif(json_extract(a.data,'$.sourceDate'),''),json_extract(a.data,'$.date'),'') sourceDate,
    coalesce(nullif(json_extract(a.data,'$.theme'),''),'Outros') theme,NULL score,'' reason,coalesce(json_extract(a.data,'$.title'),'')||' '||coalesce(json_extract(a.data,'$.summary'),'') searchable
  FROM analysis a
  UNION ALL
  SELECT 'noticia-'||r.groupId,json_object('title',r.title,'source',r.source,'sourceDate',r.sourceDate,'url',r.url,'summary',r.summary),
    0,0,r.title,r.source,r.sourceDate,
    CASE WHEN lower(r.source||' '||r.title) LIKE '%analytic%' THEN 'Mensuração'
      WHEN lower(r.source||' '||r.title) LIKE '%ads%' THEN 'Mídia paga'
      WHEN lower(r.source||' '||r.title) LIKE '%search%' THEN 'Busca'
      WHEN lower(r.source||' '||r.title) LIKE '%youtube%' THEN 'Conteúdo'
      ELSE 'Outros' END,r.relevance,r.reason,r.title||' '||r.summary
  FROM collected r WHERE r.rank=1 AND NOT EXISTS(
    SELECT 1 FROM analysis a WHERE a.id='noticia-'||r.groupId OR json_extract(a.data,'$.url')=r.url)
)`;
type SignalRow = { id: string; data: string; revision: number; example: number; theme: string; score: number | null; reason: string; sourceDate: string };
const seeds = JSON.stringify(radarSeed.records);
function toSignal({ id,data,revision,example,theme,sourceDate,score,reason }: SignalRow): RadarSignal {
  return { ...JSON.parse(data), id,revision,theme,sourceDate,reason,example:Boolean(example),score:score ?? undefined };
}
export async function radarFeed(db: D1Database, params: URLSearchParams) {
  const source = (params.get("fonte") || "").slice(0, 240);
  const theme = (params.get("categoria") || "").slice(0, 240);
  const relevant = params.get("relevancia") === "alta";
  const from = (params.get("desde") || "").slice(0, 10);
  const q = normalize((params.get("q") || "").trim().slice(0, 120));
  const page = Math.min(1000, Math.max(1, Number.parseInt(params.get("pagina") || "1", 10) || 1));
  const order = relevant ? "score DESC,sourceDate DESC,id" : "sourceDate DESC,score DESC,id";
  const [rows, facets] = await db.batch<SignalRow & { source: string }>([
    db.prepare(sourcesSql + ` SELECT * FROM feed WHERE (?='' OR source=?) AND (?='' OR theme=?)
      AND (?=0 OR score=2) AND sourceDate>=? AND instr(${folded("coalesce(title,'')||' '||coalesce(json_extract(data,'$.summary'),'')")},?)>0
      ORDER BY ${order} LIMIT 13 OFFSET ?`).bind(seeds, source, source, theme, theme, Number(relevant), from, q, (page - 1) * 12),
    db.prepare(sourcesSql + " SELECT DISTINCT source,theme FROM feed ORDER BY source,theme").bind(seeds),
  ]);
  return {
    items: rows.results.slice(0, 12).map(toSignal), next: rows.results.length > 12,
    sources: [...new Set(facets.results.map(({ source }) => source).filter(Boolean))],
    themes: [...new Set(facets.results.map(({ theme }) => theme))].sort((a, b) => a.localeCompare(b,"pt-BR")),
  };
}

export async function loadSignal(db: D1Database, id: string) {
  const stored = await db.prepare("SELECT data,revision FROM store_entries WHERE collection='records' AND id=?")
    .bind(id).first<{ data: string; revision: number }>();
  const seed = radarSeed.records.find(item => item.id === id);
  if (stored || seed) {
    const record = stored ? JSON.parse(stored.data) : seed;
    return { ...record, id, revision: stored?.revision ?? 0, example: !stored, sourceDate: record.sourceDate || record.date, theme: record.theme || "Outros" } as RadarSignal;
  }
  if (!/^noticia-[0-9a-f]{64}$/.test(id)) return null;
  const row = await db.prepare(`SELECT title,source,sourceDate,url,summary,relevance score,reason FROM radar_news
    WHERE groupId=? ORDER BY relevance DESC,sourceDate DESC,id LIMIT 1`)
    .bind(id.slice(8)).first<Omit<RadarSignal,"id" | "revision" | "theme">>();
  return row && { ...row, id, revision: 0, theme: "" };
}

export async function readExperiment(session: WorkspaceSession, id: string, revision?: number) {
  const scope = experimentAccess(session, "s.id");
  const { db } = session;
  const row = await db.prepare(`SELECT s.data,s.revision,coalesce(p.company,'') account,coalesce(p.id,'') project
    FROM store_entries s LEFT JOIN project_action_origins x ON x.kind='experiment' AND x.id=s.id
    LEFT JOIN projects p ON p.id=x.project WHERE s.collection='tests' AND s.id=? AND ${scope.sql}`)
    .bind(id,...scope.args).first<{ data: string; revision: number; account: string; project: string }>();
  if (row) {
    const historical = revision !== undefined && revision !== row.revision
      ? await db.prepare("SELECT data,revision FROM radar_experiment_versions WHERE id=? AND revision=?")
        .bind(id,revision).first<{ data: string; revision: number }>()
      : row;
    if (!historical) return null;
    const data = JSON.parse(historical.data);
    return { ...data, id, revision: historical.revision, company: data.company || row.account, project: data.project || row.project,
      example: radarSeed.tests.some(test=>test.id===id) && !data.completed } as Experiment;
  }
  const seed = (revision === undefined || revision === 0) && radarSeed.tests.find(test => test.id === id);
  return seed ? { ...seed, revision: 0, example: true } as Experiment : null;
}

export async function resolveOrigin(session: WorkspaceSession, origin: Origin): Promise<OriginLink | undefined> {
  if (origin.kind === "signal") {
    const item = await loadSignal(session.db, origin.id);
    return item ? { title: item.title, href: signalHref(item.id) } : undefined;
  }
  if (origin.kind === "experiment") {
    const item = await readExperiment(session, origin.id, origin.version);
    return item ? { title: item.title, href: "/experimentos?" + new URLSearchParams({ teste: item.id, versao: String(origin.version) }) } : undefined;
  }
  if (origin.kind === "minute") {
    const scope=accountScope(session,"r.company");
    const row=await session.db.prepare(`SELECT json_extract(r.data,'$.title') title FROM carteira_records r
      WHERE r.kind='minute' AND r.id=? AND r.company=? AND r.revision=? AND ${activeClient("r.company")} AND ${scope.sql}
      AND json_extract(r.data,'$.status')<>'Rascunho'
      AND EXISTS(SELECT 1 FROM carteira_records head WHERE head.kind='minute' AND head.id=r.id
        AND head.revision=(SELECT max(revision) FROM carteira_records WHERE kind='minute' AND id=r.id)
        AND json_extract(head.data,'$.status')<>'Rascunho')`)
      .bind(origin.id,origin.scope,origin.version,...scope.args).first<{title:string}>();
    if (row) return { title:row.title,href:"/carteira?"+new URLSearchParams({vista:"atas",ata:origin.id}) };
    return;
  }
  if ("scope" in origin) {
    const item = await resolveRecord(session, origin);
    if (item) {
      const href = origin.kind==="material" && origin.version ? item.href+"&versao="+origin.version :
        origin.kind==="decision" && origin.version ? item.href.replace("#","&versao="+origin.version+"#") : item.href;
      return { title: item.title, href };
    }
  }
}

export async function readInsights(session: WorkspaceSession, source?: string) {
  const rows = await session.db.prepare(`SELECT id,data FROM store_entries WHERE collection='insights'
    AND (?='' OR json_extract(data,'$.recordId')=? OR
      (json_extract(data,'$.origin.kind')='signal' AND json_extract(data,'$.origin.id')=?))`)
    .bind(source || "",source || "",source || "").all<{ id: string; data: string }>();
  const items = new Map<string,RadarInsight>(radarSeed.insights.filter(item => !source || item.recordId === source)
    .map(item => [item.id,{ ...item, example: true }]));
  for (const {id,data} of rows.results) items.set(id,{ ...JSON.parse(data), id });
  const results = await Promise.all([...items.values()].map(async item => {
    const sourceLink = item.origin ? await resolveOrigin(session,item.origin) : item.recordId
      ? await resolveOrigin(session,{kind:"signal",id:item.recordId,version:0}) : undefined;
    if (item.origin && !sourceLink) return undefined;
    return { ...item, sourceLink };
  }));
  return results.filter(item => item !== undefined).sort((a,b)=>b.date.localeCompare(a.date) || a.title.localeCompare(b.title,"pt-BR"));
}

const insightInput = z.object({
  action: z.literal("insight"), id: z.string().uuid(), title, text: bodyText,
  destination: z.enum(destinations), origin: originSchema.optional(),
}).strict();

export async function saveInsight(session: WorkspaceSession, raw: unknown) {
  const { id, title, text, destination, origin: inputOrigin } = insightInput.parse(raw);
  let origin = inputOrigin;
  if (origin && !await resolveOrigin(session,origin)) throw new RadarError("Origem indisponível.",404);
  if (origin?.kind === "material" || origin?.kind === "decision" || origin?.kind === "note") {
    const version = origin.kind==="material" ? await session.db.prepare("SELECT max(version) version FROM creative_materials WHERE brand=? AND id=?").bind(origin.scope,origin.id).first<number>("version") :
      origin.kind==="decision" ? await session.db.prepare("SELECT max(version) version FROM carteira_decisions WHERE id=?").bind(origin.id).first<number>("version") :
      await session.db.prepare("SELECT revision FROM space_notes WHERE id=?").bind(origin.id).first<number>("revision");
    origin = { ...origin,version:version || 0 };
  }
  if (origin?.kind === "experiment") {
    const experiment = await readExperiment(session,origin.id,origin.version);
    if (!experiment?.flow || experiment.status !== "Concluído" || !experiment.completed)
      throw new RadarError("Registre a conclusão antes de compartilhar o aprendizado.",409);
  }
  const hash = await fingerprint(JSON.stringify([session.id,title,text,destination,inputOrigin]));
  const data = { id,title,text,destination,origin,date:today(),author:session.id,flow:1,hash };
  await session.db.prepare("INSERT OR IGNORE INTO store_entries(collection,id,data,revision) VALUES('insights',?,?,1)")
    .bind(id,JSON.stringify(data)).run();
  const existing = await session.db.prepare("SELECT json_extract(data,'$.hash') hash FROM store_entries WHERE collection='insights' AND id=?")
    .bind(id).first<string>("hash");
  if (existing !== hash) throw new RadarError("Este salvamento já foi usado com outro conteúdo.",409);
  return { id, href: insightHref(id) };
}

export async function relatedExperiments(session: WorkspaceSession, key: "recordId" | "reference.id", id: string) {
  const scope = experimentAccess(session,"s.id");
  const rows = await session.db.prepare(`SELECT id,json_extract(data,'$.title') title FROM store_entries s
    WHERE collection='tests' AND json_extract(data,'$.${key}')=? AND ${scope.sql} ORDER BY id LIMIT 24`)
    .bind(id,...scope.args).all<{ id: string; title: string }>();
  return rows.results.map(row=>({ title:row.title,href:experimentHref(row.id) }));
}
type MaterialOriginRow = { kind: "signal" | "experiment"; origin: string; revision: number };
export async function materialOrigin(session: WorkspaceSession, id: string) {
  await activeMaterial(session.db,"eba",id);
  const row = await session.db.prepare("SELECT kind,origin,revision FROM radar_material_origins WHERE material=?")
    .bind(id).first<MaterialOriginRow>();
  return {
    origin:row && await resolveOrigin(session,{ kind:row.kind,id:row.origin,version:row.revision }) || undefined,
    experiments:await relatedExperiments(session,"reference.id",id),
  };
}

export async function detail(session: WorkspaceSession, id: string) {
  const item = await loadSignal(session.db,id);
  if (!item) throw new RadarError("Novidade indisponível.",404);
  const { db } = session;
  const [materials, insights, tests] = await Promise.all([
    db.prepare(`SELECT o.material id,m.title FROM radar_material_origins o JOIN creative_materials m ON m.id=o.material AND m.brand='eba'
      WHERE o.kind='signal' AND o.origin=? AND ${activeItem("material","m.id","m.brand")}
      AND NOT EXISTS(SELECT 1 FROM creative_materials n WHERE n.id=m.id AND n.brand=m.brand AND n.version>m.version)`)
      .bind(id).all<{ id: string; title: string }>(),
    readInsights(session,id), relatedExperiments(session,"recordId",id),
  ]);
  return { item, materials: materials.results.map(row=>({ title:row.title,href:materialHref(row.id) })),
    insights: insights.map(row=>({title:row.title,href:insightHref(row.id)})), tests };
}

export async function saveReference(session: WorkspaceSession, raw: unknown) {
  const { origin } = z.object({ action:z.literal("material"),origin:z.object({
    kind:z.enum(["signal","experiment"]), id:radarId, version:revision,
  }).strict() }).strict().parse(raw);
  const { db } = session;
  const item = origin.kind === "signal" ? await loadSignal(db,origin.id) : null;
  const test = origin.kind === "experiment" ? await readExperiment(session,origin.id,origin.version) : null;
  if (!item && !test) throw new RadarError("Origem indisponível.",404);
  if (test && (test.company || test.project)) throw new RadarError("Este teste tem contexto restrito. Compartilhe o insight a partir do experimento.",403);
  if (test && (!test.flow || test.status !== "Concluído" || !test.completed || !test.learning))
    throw new RadarError("Registre um aprendizado antes de salvar na Biblioteca.",409);
  const id = (item ? "RAD-" : "EXP-") + (await fingerprint(JSON.stringify([origin.kind,origin.id,item ? 0 : origin.version]))).slice(0,24);
  if (await itemArchived(db,{kind:"material",scope:"eba",target:id}))
    throw new RadarError("A referência está na Lixeira. Restaure-a para continuar.",409);
  const found = await db.prepare("SELECT 1 FROM creative_materials WHERE brand='eba' AND id=? LIMIT 1").bind(id).first();
  if (!found) {
    if (item && item.revision !== origin.version) throw new RadarError("A análise mudou. Reabra a novidade.",409);
    const name = item?.title || test!.title;
    const note = item?.summary || test?.learning || "";
    await saveMaterial(db,"eba",session.id,{ id,title:name,version:0,profile:"EBA Web",kind:item ? "Artigo" : "Experimento" },
      { note, url:externalHref(item?.url), byline:item?.source || "EBA", tags:["Radar"], related:[], segments:note ? [{text:note}] : [] },0);
  }
  await db.prepare(`INSERT OR IGNORE INTO radar_material_origins(material,kind,origin,revision,author,created)
    VALUES(?,?,?,?,?,?)`).bind(id,origin.kind,origin.id,origin.version,session.id,new Date().toISOString()).run();
  return { id, href:materialHref(id) };
}
