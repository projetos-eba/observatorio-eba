import { env } from "cloudflare:workers";
import { z } from "zod";
import { canvaConfigured, readCanva, startCanva } from "../../../crm/p06-canva";
import { crmDay, crmId, defaultGoals, draftSchema, funnelConversions, goalsSchema, originGroup, originGroups, starterTemplates, templateSchema, transitions, type CommercialDraft, type CommercialTemplate, type FunnelEvent, type Goals } from "../../../crm/p06-model";
import { businessDay, today, offsetDay } from "../../../crm/model";
import { dealScope, getCrmMember, type WorkspaceSession } from "../../../crm/session";
import { activeClient } from "../../../lixeira/server";

export const dynamic = "force-dynamic";
const cache = { "Cache-Control": "private, no-store" };
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: cache });
const error = (message: string, status = 400) => reply({ error: message }, status);
const gone = () => error("Registro indisponível.", 404);
const editable = (ctx: WorkspaceSession) => ({ canManage: ctx.admin });
const saveDraft = z.object({ id: crmId, revision: z.number().int().nonnegative(), draft: draftSchema });
const post = z.discriminatedUnion("action", [
  z.object({ action: z.literal("draft"), value: saveDraft }),
  z.object({ action: z.literal("template"), value: templateSchema }),
  z.object({ action: z.literal("goals"), value: z.unknown() }),
  z.object({ action: z.literal("canva"), value: z.object({ id: crmId, revision: z.number().int().positive() }) }),
]);

async function menu(ctx: WorkspaceSession) {
  const [drafts, templates, services] = await ctx.db.batch<Record<string, unknown>>([
    ctx.db.prepare(`SELECT id, json_extract(document,'$.details.title') title, json_extract(document,'$.step') step, updated
      FROM crm_opportunity_drafts WHERE owner=? ORDER BY updated DESC, id LIMIT 100`).bind(ctx.id),
    ctx.db.prepare(`SELECT t.document,t.version FROM crm_template_versions t WHERE t.version =
      (SELECT max(v.version) FROM crm_template_versions v WHERE v.scope=t.scope) ORDER BY t.scope`),
    ctx.db.prepare(`SELECT DISTINCT d.service FROM crm_deals d WHERE ${dealScope(ctx, "d").sql}
      AND ${activeClient("d.company")} AND d.service<>'' ORDER BY d.service LIMIT 100`).bind(...dealScope(ctx, "d").args),
  ]);
  const catalog = new Map(starterTemplates.map((item) => [item.scope.toLowerCase(), item]));
  for (const item of services.results) {
    const scope = String(item.service);
    if (!catalog.has(scope.toLowerCase())) catalog.set(scope.toLowerCase(), { scope, version: 0, labels: [], model: "", preview: "" });
  }
  for (const row of templates.results) {
    const item = { ...JSON.parse(String(row.document)), version: Number(row.version) } as CommercialTemplate;
    catalog.set(item.scope.toLowerCase(), item);
  }
  return reply({ ...editable(ctx), canva: canvaConfigured(), drafts: drafts.results, templates: [...catalog.values()] });
}

async function report(ctx: WorkspaceSession, query: URLSearchParams) {
  const from = query.get("inicio") || offsetDay(today(), -89), end = query.get("fim") || today();
  const origin = query.get("origem") || "";
  const selected = query.has("transicao") ? Number(query.get("transicao")) : -1;
  const page = Number(query.get("pagina") || 0);
  if (!crmDay.safeParse(from).success || !crmDay.safeParse(end).success || from > end ||
    (origin && !originGroups.some((value) => value === origin)) || !Number.isInteger(selected) || selected < -1 ||
    selected >= transitions.length || !Number.isInteger(page) || page < 0 || page > 10000) return error("Confira o período e a origem.");
  const visible = dealScope(ctx, "d");
  const eventFilter = "(enteredStage IS NOT NULL OR kind IN ('Atualização','Cadastro','Venda ganha','Perda'))";
  const [activities, history, unknown] = await ctx.db.batch<Record<string, unknown>>([
    ctx.db.prepare(`SELECT a.id,a.deal,a.kind,a.at,a.note,a.revision,COALESCE(a.sourceAtEvent,d.source) source,
      CASE WHEN a.kind='Venda ganha' THEN 'Venda' WHEN a.enteredStage IS NOT NULL THEN a.enteredStage
      WHEN a.kind='Cadastro' AND a.revision=1 THEN 'Entrada'
      WHEN a.kind='Atualização' AND (a.note IN ('Entrada','Qualificação','Diagnóstico','Proposta','Negociação')
        OR substr(a.note,1,instr(a.note,' · ')-1) IN ('Entrada','Qualificação','Diagnóstico','Proposta','Negociação'))
        THEN CASE WHEN instr(a.note,' · ')>0 THEN substr(a.note,1,instr(a.note,' · ')-1) ELSE a.note END END stage,
      CASE WHEN a.kind='Venda ganha' THEN COALESCE(json_extract(a.commercialData,'$.once'),d.once) END once
      FROM crm_activities a JOIN crm_deals d ON d.id=a.deal WHERE ${visible.sql} AND ${activeClient("d.company")}
      AND ${eventFilter} AND a.at<? AND d.id IN(SELECT deal FROM crm_activities WHERE at>=? AND at<? AND ${eventFilter})
      ORDER BY a.deal,a.revision`).bind(...visible.args, offsetDay(end, 1) + "T03:00:00", from + "T03:00:00", offsetDay(end, 1) + "T03:00:00"),
    ctx.db.prepare(`SELECT document,version,updated FROM crm_goal_versions WHERE origin IN ('',?) AND start<=? AND end>=?
      ORDER BY (origin<>'') DESC,start DESC,end ASC,version DESC LIMIT 50`).bind(origin, end, from),
    ctx.db.prepare(`SELECT count(*) total FROM crm_deals d WHERE ${visible.sql} AND ${activeClient("d.company")}
      AND NOT EXISTS(SELECT 1 FROM crm_activities a WHERE a.deal=d.id AND a.kind='Cadastro')`).bind(...visible.args),
  ]);
  const events = activities.results as unknown as (FunnelEvent & { once: number | null })[];
  const versions = history.results.map((row) => ({ ...JSON.parse(String(row.document)), version: Number(row.version), updated: row.updated })) as (Goals & { updated: string })[];
  const goal = versions.find((row) => row.from <= end && row.end >= end) ?? defaultGoals(from, end);
  const metrics = funnelConversions(events, from, end, origin);
  const included = events.filter((item) => {
    const day = businessDay(new Date(item.at));
    return day >= from && day <= end && (!origin || originGroup(item.source) === origin);
  });
  const sales = new Map(included.filter((item) => item.kind === "Venda ganha").map((item) => [item.deal, item]));
  const counts = {
    entries: new Set(included.filter((item) => item.kind === "Cadastro").map((item) => item.deal)).size,
    proposals: new Set(included.filter((item) => item.stage === "Proposta").map((item) => item.deal)).size,
    sales: sales.size,
    contracted: [...sales.values()].reduce((sum, item) => sum + (item.once ?? 0), 0),
    unknown: Number(unknown.results[0]?.total ?? 0),
  };
  return reply({ ...editable(ctx), goal, versions, counts,
    metrics: metrics.map(({ evidence, ...row }, index) => (
      { ...row, evidence: index === selected ? evidence.slice(page * 20, page * 20 + 20) : [], total: evidence.length }
    )),
  });
}

async function fileAccess(ctx: WorkspaceSession, id: string, attachment?: string) {
  const draft = await ctx.db.prepare("SELECT 1 FROM crm_opportunity_drafts WHERE id=? AND owner=?").bind(id, ctx.id).first();
  if (draft) return true;
  const scope = dealScope(ctx, "d");
  return !!(await ctx.db.prepare(`SELECT 1 FROM crm_deals d JOIN crm_opportunity_details m ON m.deal=d.id
    WHERE d.id=? AND ${scope.sql} AND ${activeClient("d.company")} AND
    ${attachment ? "json_extract(m.document,'$.pdf')=?" : "d.status='Aberto'"}`)
    .bind(id, ...scope.args, ...(attachment ? [attachment] : [])).first());
}
const proposalKey = (deal: string, file: string) => "crm-propostas/" + deal + "/" + file;

export async function GET(req: Request) {
  try {
    const ctx = await getCrmMember();
    if (!ctx) return error("Entre para acessar o CRM.", 401);
    const query = new URL(req.url).searchParams;
    if (query.has("canva")) {
      const deal = crmId.safeParse(query.get("id")), key = query.get("canva") || "";
      if (!deal.success || !/^[0-9a-f]{64}$/.test(key)) return gone();
      if (!(await ctx.db.prepare("SELECT 1 FROM crm_opportunity_drafts WHERE id=? AND owner=?").bind(deal.data, ctx.id).first())) return gone();
      const job = await readCanva(ctx, deal.data, key);
      return job ? reply(job) : gone();
    }
    if (query.has("funil")) return await report(ctx, query);
    if (query.has("arquivo")) {
      const file = crmId.safeParse(query.get("arquivo")), id = crmId.safeParse(query.get("id"));
      if (!file.success || !id.success || !(await fileAccess(ctx, id.data, file.data))) return gone();
      const object = await env.BUCKET?.get(proposalKey(id.data, file.data));
      if (!object) return gone();
      const name = encodeURIComponent(object.customMetadata?.name || "Proposta.pdf").replace(/['()*]/g, (character) => "%" + character.charCodeAt(0).toString(16));
      return new Response(object.body, { headers: { ...cache, "Content-Type": "application/pdf", "Content-Disposition": "attachment; filename*=UTF-8''" + name,
        "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'" } });
    }
    if (query.has("rascunho")) {
      const parsed = crmId.safeParse(query.get("rascunho"));
      if (!parsed.success) return gone();
      const row = await ctx.db.prepare("SELECT document,revision FROM crm_opportunity_drafts WHERE id=? AND owner=?")
        .bind(parsed.data, ctx.id).first<{ document: string; revision: number }>();
      return row ? reply({ draft: JSON.parse(row.document) as CommercialDraft, revision: row.revision }) : gone();
    }
    return await menu(ctx);
  } catch {
    return error("Não foi possível carregar os dados comerciais.", 503);
  }
}
export async function PUT(req: Request) {
  const url = new URL(req.url);
  if (req.headers.get("origin") !== url.origin) return error("Origem inválida.", 403);
  if (req.headers.get("content-type") !== "application/pdf") return error("Escolha um PDF válido.", 415);
  try {
    const ctx = await getCrmMember();
    if (!ctx) return error("Entre para continuar.", 401);
    const id = crmId.safeParse(url.searchParams.get("id")), file = crmId.safeParse(url.searchParams.get("arquivo"));
    if (!id.success || !file.success || !(await fileAccess(ctx, id.data))) return gone();
    const name = (url.searchParams.get("nome") || "Proposta.pdf").replace(/[^\p{L}\p{N} _.-]/gu, "_").slice(0, 180);
    if (!req.body || !env.BUCKET) return error("Armazenamento indisponível.", 503);
    const reader = req.body.getReader(), chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.length;
      if (total > 15 * 1024 * 1024) { await reader.cancel(); return error("O PDF deve ter até 15 MB.", 413); }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") return error("Escolha um PDF válido.", 415);
    const stored = await env.BUCKET.put(proposalKey(id.data, file.data), bytes, { onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: "application/pdf" }, customMetadata: { name } });
    return stored ? reply({ id: file.data, name }, 201) : error("O identificador já foi usado.", 409);
  } catch {
    return error("Não foi possível vincular o PDF.", 503);
  }
}

export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) return error("Origem inválida.", 403);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return error("Formato inválido.", 415);
  const raw = await req.text();
  if (raw.length > 128000) return error("O conteúdo ultrapassou o limite.", 413);
  const payload = post.safeParse(await Promise.resolve().then(() => JSON.parse(raw)).catch(() => null));
  if (!payload.success) return error("Confira os campos e tente salvar novamente.");
  try {
    const ctx = await getCrmMember();
    if (!ctx) return error("Entre para continuar.", 401);
    const { action, value } = payload.data;
    const now = new Date().toISOString();
    if (action === "canva") {
      const row = await ctx.db.prepare("SELECT document FROM crm_opportunity_drafts WHERE id=? AND owner=? AND revision=?")
        .bind(value.id, ctx.id, value.revision).first<{ document: string }>();
      if (!row) return gone();
      try {
        const job = await startCanva(ctx, value.id, draftSchema.parse(JSON.parse(row.document)));
        return job ? reply(job) : error("A geração exige uma integração do Canva e um modelo de marca configurados.", 422);
      } catch (problem) {
        if (problem instanceof Error && problem.message.startsWith("O Canva")) return error(problem.message, 422);
        return error("Não foi possível gerar a proposta no Canva.", 503);
      }
    }
    if (action === "draft") {
      const document = JSON.stringify(value.draft);
      const row = await ctx.db.prepare(`INSERT INTO crm_opportunity_drafts(id,owner,revision,document,updated)
        SELECT ?,?,1,?,? WHERE NOT EXISTS(SELECT 1 FROM crm_deals WHERE id=?) AND
        (?=0 OR EXISTS(SELECT 1 FROM crm_opportunity_drafts WHERE id=? AND owner=?))
        ON CONFLICT(id) DO UPDATE SET revision=crm_opportunity_drafts.revision+1,
        document=excluded.document,updated=excluded.updated
        WHERE crm_opportunity_drafts.owner=? AND crm_opportunity_drafts.revision=? RETURNING revision`)
        .bind(value.id, ctx.id, document, now, value.id, value.revision, value.id, ctx.id, ctx.id, value.revision)
        .first<{ revision: number }>();
      if (row) return reply(row);
      const replay = await ctx.db.prepare("SELECT revision FROM crm_opportunity_drafts WHERE id=? AND owner=? AND document=?")
        .bind(value.id, ctx.id, document).first<{ revision: number }>();
      return replay ? reply(replay) : error("O rascunho mudou em outra sessão. Reabra a versão salva antes de continuar.", 409);
    }
    if (!ctx.admin) return error("A configuração exige um administrador.", 403);
    if (action === "template") {
      const result = await ctx.db.prepare(`INSERT INTO crm_template_versions(scope,version,document,author,updated)
        SELECT ?,?,?,?,? WHERE ?=COALESCE((SELECT max(version) FROM crm_template_versions WHERE scope=?),0)
        ON CONFLICT DO NOTHING RETURNING version`).bind(value.scope.toLowerCase(), value.version + 1, JSON.stringify(value),
        ctx.id, now, value.version, value.scope.toLowerCase()).first();
      return result ? reply(result) : error("O modelo foi atualizado. Reabra a versão atual.", 409);
    }
    const goal = goalsSchema.safeParse(value);
    if (!goal.success) return error("Confira as datas, metas e limites.");
    const { origin, from, end, version } = goal.data;
    const result = await ctx.db.prepare(`INSERT INTO crm_goal_versions(origin,start,end,version,document,author,updated)
      SELECT ?,?,?,?,?,?,? WHERE ?=COALESCE((SELECT max(version) FROM crm_goal_versions WHERE origin=? AND start=? AND end=?),0)
      ON CONFLICT DO NOTHING RETURNING version`).bind(origin, from, end, version + 1, JSON.stringify(goal.data),
      ctx.id, now, version, origin, from, end).first();
    return result ? reply(result) : error("A meta foi atualizada. Reabra a versão atual.", 409);
  } catch {
    return error("Não foi possível salvar. Tente novamente.", 503);
  }
}
