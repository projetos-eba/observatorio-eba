import { readBoundedText } from "../../lib/http-body";
import { z } from "zod";
import { validDate } from "../carteira/csv";
import { type Daily, type Provider } from "./model";

export type OAuth = { clientId: string; clientSecret: string; refreshToken: string; developerToken?: string };
const numeric = z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)]).transform(Number).pipe(z.number().finite());
const date = z.string().refine(validDate);
const adsRows = z.object({ results: z.array(z.object({
  campaign: z.object({ id: z.string().regex(/^\d+$/), name: z.string() }),
  segments: z.object({ date }),
  customer: z.object({ currencyCode: z.string().regex(/^[A-Z]{3}$/) }),
  metrics: z.object({
    costMicros: numeric.optional().default(0), impressions: numeric.optional().default(0),
    clicks: numeric.optional().default(0), conversions: numeric.optional().default(0),
  }),
})).optional().default([]), nextPageToken: z.string().optional() });
const analytics = z.object({ rows: z.array(z.object({
  dimensionValues: z.tuple([z.object({ value: z.string().regex(/^\d{8}$/) })]),
  metricValues: z.tuple([z.object({ value: numeric }), z.object({ value: numeric })]),
})).optional().default([]) });
const consoleRows = z.object({ rows: z.array(z.object({
  keys: z.tuple([date]), clicks: numeric, impressions: numeric,
})).optional().default([]) });

export class ProviderError extends Error {
  constructor(message: string, readonly status = 503, readonly code = "") { super(message); }
}

export async function googleRequest<T>(url: string, init: RequestInit, schema: z.ZodType<T, z.ZodTypeDef, unknown>, fetcher: typeof fetch) {
  let response: Response;
  try {
    response = await fetcher(url, { ...init, signal: AbortSignal.timeout(12000), redirect: "manual" });
  } catch {
    throw new ProviderError("A consulta ao Google excedeu o prazo ou ficou indisponível.");
  }
  if (response.status === 429) throw new ProviderError("O Google limitou as consultas. Aguarde para tentar de novo.", 429);
  if (response.status === 400 || response.status === 401 || response.status === 403) {
    const raw = await readBoundedText(response, 16000).catch(() => "");
    if (url === "https://oauth2.googleapis.com/token" && /"error"\s*:\s*"invalid_grant"/.test(raw))
      throw new ProviderError("A autorização pelo Google expirou ou foi revogada.", 409, "authorization_required");
    if (url === "https://oauth2.googleapis.com/token" && /"error"\s*:\s*"invalid_client"/.test(raw))
      throw new ProviderError("O Google recusou as credenciais do Hub. Confira o ID e o segredo em Configuração da agência.", 422);
    if (url.startsWith("https://googleads.googleapis.com/") && raw.includes("CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION"))
      throw new ProviderError("Solicite acesso Explorer ou superior na página da Google Ads API no projeto do Hub.", 422, "ads_explorer");
    throw new ProviderError("O Google recusou a consulta. Confira se a conta da EBA ainda tem acesso ao recurso.", 422);
  }
  if (!response.ok) throw new ProviderError("O Google está temporariamente indisponível.");
  let body: unknown;
  try {
    body = JSON.parse(await readBoundedText(response, 4_000_000));
  } catch {
    throw new ProviderError("A resposta do Google está incompleta ou excede o limite de leitura.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ProviderError("O Google devolveu um relatório incompleto.");
  return parsed.data;
}

export async function readGoogle(source: { provider: Exclude<Provider, "meta_ads">; resource: string; manager?: string; currency?: string },
  auth: OAuth, from: string, through: string, fetcher: typeof fetch = (url, init) => fetch(url, init)) {
  const token = await googleRequest("https://oauth2.googleapis.com/token", {
    method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", client_id: auth.clientId, client_secret: auth.clientSecret, refresh_token: auth.refreshToken }),
  }, z.object({ access_token: z.string().min(1) }), fetcher);
  const headers: Record<string, string> = { Authorization: "Bearer " + token.access_token, "Content-Type": "application/json" };
  let rows: Daily[] = [];
  if (source.provider === "google_ads") {
    if (auth.developerToken) headers["developer-token"] = auth.developerToken;
    if (source.manager) headers["login-customer-id"] = source.manager;
    let cursor: string | undefined;
    for (let i = 0; i < 8; i++) {
      const got: z.output<typeof adsRows> = await googleRequest("https://googleads.googleapis.com/v26/customers/" + source.resource + "/googleAds:search", {
        method: "POST", headers, body: JSON.stringify({
          query: `SELECT customer.currency_code,campaign.id,campaign.name,segments.date,metrics.cost_micros,metrics.impressions,
            metrics.clicks,metrics.conversions FROM campaign WHERE segments.date BETWEEN '${from}' AND '${through}'`,
          pageToken: cursor,
        }),
      }, adsRows, fetcher);
      if (got.results.some((row) => row.customer.currencyCode !== source.currency))
        throw new ProviderError("A moeda informada difere da configuração da conta Ads.", 422);
      if (rows.length + got.results.length > 32_000) throw new ProviderError("A conta ultrapassou o limite de linhas por coleta.", 422);
      rows.push(...got.results.map(({ campaign, segments, metrics }) => ({ day: segments.date, campaign: campaign.id, name: campaign.name,
        values: { spend: metrics.costMicros / 1_000_000, paidImpressions: metrics.impressions, paidClicks: metrics.clicks, adConversions: metrics.conversions } })));
      cursor = got.nextPageToken;
      if (!cursor) break;
    }
    if (cursor) throw new ProviderError("A conta ultrapassou o limite de linhas por coleta.", 422);
  } else if (source.provider === "ga4") {
    const got = await googleRequest("https://analyticsdata.googleapis.com/v1beta/properties/" + source.resource + ":runReport", {
      method: "POST", headers, body: JSON.stringify({
        dateRanges: [{ startDate: from, endDate: through }], dimensions: [{ name: "date" }],
        metrics: [{ name: "sessions" }, { name: "keyEvents" }], keepEmptyRows: true,
      }),
    }, analytics, fetcher);
    rows = got.rows.map(({ dimensionValues: [{ value: day }], metricValues: [{ value: sessions }, { value: keyEvents }] }) => ({
      day: day.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"), campaign: "", name: "", values: { sessions, keyEvents },
    }));
  } else {
    const got = await googleRequest("https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(source.resource) + "/searchAnalytics/query", {
      method: "POST", headers, body: JSON.stringify({ startDate: from, endDate: through, dimensions: ["date"], type: "web", dataState: "final", rowLimit: 1000 }),
    }, consoleRows, fetcher);
    rows = got.rows.map(({ keys: [day], clicks, impressions }) => ({
      day, campaign: "", name: "", values: { organicClicks: clicks, organicImpressions: impressions },
    }));
  }
  if (rows.some((row) => !validDate(row.day) || row.day < from || row.day > through)) throw new ProviderError("O relatório devolveu datas fora do período.");
  return [...new Map(rows.map((row) => [row.day + ":" + row.campaign, row])).values()];
}
