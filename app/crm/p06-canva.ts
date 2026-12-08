import { env } from "cloudflare:workers";
import { fingerprint } from "../conteudo/server";
import { money } from "./model";
import { toMoneyCents, type CommercialDraft } from "./p06-model";
import type { WorkspaceSession } from "./session";

const api = "https://api.canva.com/rest/v1";
const scope = "service:brandtemplate:content:read service:design:content:write service:design:meta:read";
const identifiers = /^[A-Za-z0-9_-]{1,160}$/;
type CanvaJob = { id: string; status: string; result?: { design?: { urls?: { edit_url?: string } } } };
type Stored = { provider: string | null; url: string | null };
export const canvaConfigured = () => !!(env.EBA_CANVA_CLIENT_ID && env.EBA_CANVA_CLIENT_SECRET);
export function canvaTemplateId(model: string) {
  if (!model) return "";
  const url = new URL(model);
  if (url.protocol !== "https:" || !["canva.com", "www.canva.com"].includes(url.hostname)) return "";
  return url.pathname.match(/^\/brand\/brand-templates\/([A-Za-z0-9_-]{1,160})\/?$/)?.[1] ?? "";
}
async function token() {
  const response = await fetch(api + "/oauth/token", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Basic " + btoa(env.EBA_CANVA_CLIENT_ID + ":" + env.EBA_CANVA_CLIENT_SECRET) },
    body: new URLSearchParams({ grant_type: "client_credentials", scope }),
  });
  if (!response.ok) throw Error("A integração com o Canva não está disponível.");
  const body = await response.json() as { access_token?: string };
  if (!body.access_token) throw Error("A integração com o Canva não está disponível.");
  return body.access_token;
}
function canvaJobUrl(job: CanvaJob) {
  const value = job.result?.design?.urls?.edit_url;
  if (!value) return null;
  const url = new URL(value);
  return url.protocol === "https:" && ["canva.com", "www.canva.com"].includes(url.hostname) ? value : null;
}
function confirmedFields(draft: CommercialDraft) {
  const { details, fields } = draft;
  const moneyLabel = (value: string) => Number.isFinite(toMoneyCents(value)) ? money(toMoneyCents(value)) : "";
  return {
    titulo: details.title, cliente: fields.company || fields.name, escopo: fields.service,
    investimento: [moneyLabel(fields.once), moneyLabel(fields.monthly)].filter(Boolean).join(" · ") || moneyLabel(details.estimate),
    recorrencia: details.recurrence, condicoes: details.payment, prazo: details.deliveryTime, resumo: details.summary,
    entregaveis: details.deliveries[fields.service]?.items.filter((item) => item.checked && item.label).map((item) => item.label).join("\n") || "",
  };
}
export async function startCanva(ctx: WorkspaceSession, deal: string, draft: CommercialDraft) {
  const edition = draft.details.deliveries[draft.fields.service];
  const template = await ctx.db.prepare("SELECT json_extract(document,'$.model') model FROM crm_template_versions WHERE scope=? AND version=?")
    .bind(draft.fields.service.toLowerCase(), edition?.version ?? -1).first<{ model: string }>();
  const templateId = canvaTemplateId(template?.model ?? "");
  if (!templateId || !canvaConfigured()) return null;
  const values = confirmedFields(draft);
  const id = await fingerprint(JSON.stringify([deal, templateId, values]));
  const existing = await ctx.db.prepare("SELECT provider,url FROM crm_canva_jobs WHERE id=? AND deal=? AND owner=?").bind(id, deal, ctx.id).first<Stored>();
  if (existing) return { id, ...existing };
  const accessToken = await token();
  const headers = { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" };
  const dataset = await fetch(api + "/brand-templates/" + templateId + "/dataset", { headers, redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!dataset.ok) throw Error("O Canva não disponibilizou os campos deste modelo.");
  const response = await dataset.json() as { dataset?: Record<string, { type: string }> };
  const data = Object.fromEntries(Object.entries(values).filter(([key, value]) => value && response.dataset?.[key]?.type === "text")
    .map(([key, value]) => [key, { type: "text", text: value }]));
  if (!Object.keys(data).length) throw Error("O Canva precisa de campos reconhecidos pelo HUB. Associe ao modelo campos de texto reconhecidos pelo HUB.");
  const reservation = await ctx.db.prepare("INSERT INTO crm_canva_jobs(id,deal,owner) VALUES(?,?,?) ON CONFLICT DO NOTHING RETURNING id")
    .bind(id, deal, ctx.id).first();
  if (!reservation) return { id, provider: null, url: null };
  const generated = await fetch(api + "/autofills", { method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ type: "create_from_brand_template", brand_template_id: templateId, data }) });
  if (!generated.ok) {
    if (generated.status >= 400 && generated.status < 500) await ctx.db.prepare("DELETE FROM crm_canva_jobs WHERE id=?").bind(id).run();
    throw Error("O Canva não iniciou a proposta. Confira os acessos e o modelo configurado.");
  }
  const { job } = await generated.json() as { job: CanvaJob };
  if (!identifiers.test(job?.id)) throw Error("O Canva não devolveu um identificador para acompanhar a proposta.");
  const url = canvaJobUrl(job);
  await ctx.db.prepare("UPDATE crm_canva_jobs SET provider=?,url=? WHERE id=?").bind(job.id, url, id).run();
  return { id, provider: job.id, url };
}
export async function readCanva(ctx: WorkspaceSession, deal: string, id: string) {
  const job = await ctx.db.prepare("SELECT provider,url FROM crm_canva_jobs WHERE id=? AND deal=? AND owner=?")
    .bind(id, deal, ctx.id).first<Stored>();
  if (!job) return null;
  if (job.url) return { url: job.url, state: "success" };
  if (!job.provider || !identifiers.test(job.provider) || !canvaConfigured()) return { state: "unconfirmed" };
  const response = await fetch(api + "/autofills/" + job.provider, {
    headers: { Authorization: "Bearer " + await token() }, redirect: "error", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("Não foi possível consultar a proposta no Canva.");
  const result = await response.json() as { job: CanvaJob };
  const url = canvaJobUrl(result.job);
  if (url) await ctx.db.prepare("UPDATE crm_canva_jobs SET url=? WHERE id=?").bind(url, id).run();
  if (result.job.status === "failed")
    await ctx.db.prepare("DELETE FROM crm_canva_jobs WHERE id=? AND url IS NULL").bind(id).run();
  return { url, state: result.job.status };
}
