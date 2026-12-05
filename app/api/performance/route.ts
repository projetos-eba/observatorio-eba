import { readJsonRequest, RequestBodyError } from "../../../lib/http-body";
import { z } from "zod";
import { validDate } from "../../carteira/csv";
import { fail, reply, sameOrigin } from "../../conteudo/server";
import { offsetDay, today } from "../../crm/model";
import { accountScope, getCrmMember } from "../../crm/session";
import { collectGoogle, configureSource } from "../../performance/collection";
import { googleReadiness } from "../../performance/google-settings";
import { ProviderError } from "../../performance/google";
import { catalog, goalMetrics, providers, quarterOf, type Metric } from "../../performance/model";
import { observations, preferredPeriod } from "../../performance/consultation";
import { getCampaignPage, getDailySeries, getPerformance, getPerformanceSources } from "../../performance/report";

import { activeClient, archiveConflictMessage, isArchiveConflict, itemArchived } from "../../lixeira/server";

export const dynamic = "force-dynamic";
const quarter = z.string().regex(/^20\d{2}-Q[1-4]$/);
const id = z.string().min(1).max(180);
const short = z.string().trim().min(1).max(240);
const secret = z.string().trim().min(1).max(4000);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("target"), company: id, quarter, metric: z.enum(goalMetrics), target: z.number().int().positive().max(1e10) }),
  z.object({ action: z.literal("sync"), source: z.string().uuid() }),
  z.object({ action: z.literal("disconnect"), source: z.string().uuid() }),
  z.object({
    action: z.literal("source"), company: id, provider: z.enum(providers), resource: short, name: short,
    currency: z.string().regex(/^[A-Z]{3}$/).optional(), manager: z.string().regex(/^\d{10}$/).optional(),
    auth: z.object({ clientId: secret, clientSecret: secret, refreshToken: secret, developerToken: secret.optional() }).optional(),
  }),
]);
function searchProperty(value: string) {
  if (/^sc-domain:[a-z0-9.-]+\.[a-z]{2,}$/i.test(value)) return true;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return /^https?:$/.test(url.protocol) && !url.username && !url.password && !url.hash && !url.search;
}

export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para abrir o painel de performance.", 401);
    const query = new URL(request.url).searchParams;
    const allowed = accountScope(session, "a.company");
    const client = query.get("cliente");
    const archived = client ? await session.db.prepare(`SELECT ac.at FROM workspace_archived_clients ac
      JOIN crm_accounts a ON a.company=ac.company WHERE ac.company=? AND (${allowed.sql})`)
      .bind(client, ...allowed.args).first<{ at: string }>() : null;
    const scope = archived
      ? { sql: `(${allowed.sql}) AND a.company=?`, args: [...allowed.args, client] }
      : { sql: `(${allowed.sql}) AND ${activeClient("a.company")}`, args: allowed.args };
    if (query.get("vista") === "fontes") {
      const sources = await getPerformanceSources(session.db, scope);
      return reply({ ...sources, admin: session.admin && !archived, google: session.admin && !archived ? await googleReadiness(session.db) : undefined });
    }
    const day = today();
    const archivedDay = archived ? new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date(archived.at)) : day;
    const requestedThrough = query.get("ate") || archivedDay;
    const through = archived && requestedThrough > archivedDay ? archivedDay : requestedThrough;
    if (!validDate(requestedThrough) || requestedThrough > day) return fail("A data final deve ser válida e até hoje.");
    const requestedFrom = query.get("de") || offsetDay(through, -29);
    const from = archived && validDate(requestedFrom) && requestedFrom > through ? offsetDay(through, -29) : requestedFrom;
    const period = query.get("trimestre") || quarterOf(archivedDay);
    if (!validDate(from) || from > through ||
      from < offsetDay(through, -91) || !quarter.safeParse(period).success) return fail("Confira o período. Selecione até 92 dias.");
    if (query.get("vista") === "serie") {
      const source = query.get("fonte") || "";
      const metric = query.get("indicador") || "";
      if (!z.string().uuid().safeParse(source).success || !Object.hasOwn(catalog, metric) || metric === "opportunities")
        return fail("Selecione uma fonte e um indicador de mídia ou tráfego.");
      const series = await getDailySeries(session.db, scope, from, through, source, metric as Metric);
      return series ? reply(series) : fail("Fonte indisponível.", 404);
    }
    if (query.get("vista") === "comparacao") {
      const previous = preferredPeriod(from, through);
      return reply({ ...previous, ...await observations(session.db, scope, previous.from, previous.through) });
    }
    if (query.get("vista") === "campanhas") {
      const company = query.get("cliente");
      const page = Number(query.get("pagina") || "1");
      if ((company && !id.safeParse(company).success) || !Number.isSafeInteger(page) || page < 1 || page > 100_000)
        return fail("Confira o cliente e a página selecionados.");
      const filter = company ? { sql: `(${scope.sql}) AND a.company=?`, args: [...scope.args, company] } : scope;
      return reply(await getCampaignPage(session.db, filter, from, through, page, query.get("fonte") || ""));
    }
    return reply({ ...await getPerformance(session.db, scope, from, through, period, session.admin && !archived, archivedDay), readOnly: !!archived });
  } catch {
    return fail("Não foi possível carregar a performance.", 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para configurar a performance.", 401);
    if (!session.admin) return fail("A configuração é reservada a administradores.", 403);
    const checked = command.safeParse(await readJsonRequest(request, 32_768));
    if (!checked.success) return fail("Confira os campos da configuração.");
    const { db } = session;
    const data = checked.data;
    if (data.action === "sync") {
      if (await session.db.prepare("SELECT 1 FROM performance_imports WHERE source=? LIMIT 1").bind(data.source).first()) {
        const queued = await session.db.prepare("UPDATE performance_sources SET attempt='',error='' WHERE id=? AND (credential IS NOT NULL OR (googleShared=1 AND EXISTS(SELECT 1 FROM performance_google_authorizations a WHERE a.provider=performance_sources.provider AND a.expired=0)))").bind(data.source).run();
        return queued.meta.changes ? reply({ ok: true, message: "Importação na fila do Worker." }, 202) : fail("Reconecte a fonte Google para importar os dados.", 409);
      }
      await collectGoogle(db, data.source, true);
      return reply({ ok: true });
    }
    if (data.action === "disconnect") {
      const changed = await db.prepare(`UPDATE performance_sources SET credential=NULL,googleShared=0,lock='',generation=?,error='Coleta desativada'
        WHERE id=? AND provider<>'meta_ads'`).bind(crypto.randomUUID(), data.source).run();
      return changed.meta.changes ? reply({ ok: true }) : fail("Fonte Google indisponível.", 404);
    }
    if (await itemArchived(db, { kind: "client", scope: "", target: data.company })) return fail(archiveConflictMessage, 409);
    if (!(await db.prepare("SELECT 1 FROM crm_accounts WHERE company=?").bind(data.company).first()))
      return fail("Cliente indisponível.", 404);
    if (data.action === "target") {
      await db.prepare(`INSERT INTO performance_targets(company,quarter,metric,target) VALUES(?,?,?,?)
        ON CONFLICT(company,quarter,metric) DO UPDATE SET target=excluded.target`).bind(data.company, data.quarter, data.metric, data.target).run();
      return reply({ ok: true });
    }
    const { auth, company, provider, resource, name, currency, manager } = data;
    const format = provider === "search_console" ? searchProperty(resource) : (provider === "google_ads" ? /^\d{10}$/ : /^\d{1,32}$/).test(resource);
    if (!format || (provider === "meta_ads" ? !!auth : !auth) || (provider === "google_ads" && (!currency)))
      return fail("Confira o identificador, a moeda e as credenciais do provedor.");
    await configureSource(db, { company, provider, resource, config: { name, currency, manager } }, auth);
    return reply({ ok: true });
  } catch (error) {
    if (isArchiveConflict(error)) return fail(archiveConflictMessage, 409);
    if (error instanceof RequestBodyError) return fail(error.message, error.status);
    return error instanceof ProviderError ? fail(error.message, error.status) : fail("Não foi possível salvar a configuração.", 503);
  }
}
