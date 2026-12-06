import { offsetDay, today } from "../crm/model";
import { decrypt, encrypt } from "../integracoes/vault";
import { ProviderError, readGoogle, type OAuth } from "./google";
import { legacyGoogleCredentials, type GoogleGrant } from "./google-oauth";
import { agencyAuthorization, agencyReconnect, expireAgencyAuthorization } from "./google-settings";
import type { GoogleProvider } from "./model";
import type { Daily, Provider, SourceConfig } from "./model";

import { activeClient, archiveConflictMessage, itemArchived } from "../lixeira/server";

type Configuration = { company: string; provider: Provider; resource: string; config: SourceConfig };
type StoredSource = Omit<Configuration, "config"> & { id: string; config: string; credential: string | null; googleShared: number; generation: string; synced: string; error: string };
const context = (provider: Provider, resource: string, company: string) => JSON.stringify(["performance", provider, resource, company]);

function writeDays(db: D1Database, id: string, from: string, through: string, rows: Daily[], generation: string) {
  const guard = "EXISTS(SELECT 1 FROM performance_sources WHERE id=? AND generation=?)";
  const commands = [db.prepare(`DELETE FROM performance_daily WHERE source=? AND day BETWEEN ? AND ? AND ${guard}`)
    .bind(id, from, through, id, generation)];
  for (let i = 0; i < rows.length; i += 480) {
    commands.push(db.prepare(`INSERT INTO performance_daily(source,day,campaign,data)
      SELECT ?,json_extract(value,'$.day'),json_extract(value,'$.campaign'),value FROM json_each(?) WHERE ${guard}`)
      .bind(id, JSON.stringify(rows.slice(i, i + 480)), id, generation));
  }
  return commands;
}

export async function configureSource(db: D1Database, source: Configuration, auth?: OAuth) {
  const { company, provider, resource, config } = source;
  if (await itemArchived(db, { kind: "client", scope: "", target: company })) throw new ProviderError(archiveConflictMessage, 409);
  const existing = await db.prepare("SELECT id,company,generation FROM performance_sources WHERE provider=? AND resource=?")
    .bind(provider, resource).first<{ id: string; company: string; generation: string }>();
  if (existing && existing.company !== company) throw new ProviderError("Este recurso já pertence a outro cliente.", 409);
  if (provider === "meta_ads") {
    const meta = await db.prepare("SELECT data FROM integration_resources WHERE brand='eba' AND provider='meta_ads' AND id=?")
      .bind(resource).first<{ data: string }>();
    if (!meta) throw new ProviderError("Sincronize a conta Meta Ads em Integrações primeiro.", 422);
    Object.assign(config, JSON.parse(meta.data));
  }
  const id = existing?.id || crypto.randomUUID();
  const generation = crypto.randomUUID(), time = new Date().toISOString();
  const through = offsetDay(today(), provider === "search_console" ? -4 : -2);
  const from = offsetDay(through, -41);
  const rows = auth && provider !== "meta_ads" ? await readGoogle({ provider, resource, ...config }, auth, from, through) : [];
  const credential = auth ? await encrypt(auth, context(provider, resource, company)) : null;
  const statement = existing ? db.prepare(`UPDATE performance_sources SET config=?,credential=?,googleShared=0,generation=?,synced=?,fromDay=?,throughDay=?,attempt='',lock='',error=''
    WHERE id=? AND generation=?`).bind(JSON.stringify(config), credential, generation, auth ? time : "", auth ? from : "", auth ? through : "", id, existing.generation) :
    db.prepare(`INSERT INTO performance_sources(id,company,provider,resource,config,credential,generation,synced,fromDay,throughDay)
      VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(provider,resource) DO NOTHING`)
      .bind(id, company, provider, resource, JSON.stringify(config), credential, generation, auth ? time : "", auth ? from : "", auth ? through : "");
  const [saved] = await db.batch([statement, ...(auth ? writeDays(db, id, from, through, rows, generation) : [])]);
  if (!saved.meta.changes) throw new ProviderError("A conexão mudou em outra sessão.", 409);
  return id;
}

type Binding = { refreshToken: string; grant: string; member: string } | { authorization: string };
export async function queueGoogle(db: D1Database, source: Configuration, binding: Binding) {
  const { provider, company, resource, config } = source;
  if (await itemArchived(db, { kind: "client", scope: "", target: company })) throw new ProviderError(archiveConflictMessage, 409);
  const generation = crypto.randomUUID();
  const shared = "authorization" in binding;
  const credential = shared ? null : await encrypt({ kind: "google", refreshToken: binding.refreshToken } satisfies GoogleGrant, context(provider, resource, company));
  const guard = shared ? {
    sql: "SELECT 1 FROM performance_google_authorizations WHERE provider=? AND generation=? AND expired=0",
    values: [provider, binding.authorization],
  } : {
    sql: "SELECT 1 FROM performance_google_grants WHERE id=? AND member=? AND taken=2 AND expires>?",
    values: [binding.grant, binding.member, new Date().toISOString()],
  };
  const id = crypto.randomUUID();
  const end = offsetDay(today(), provider === "search_console" ? -4 : -2);
  const windows = Array.from({ length: 13 }, (_, index) => ({
    from: offsetDay(end, -Math.min(89, index * 7 + 6)), through: offsetDay(end, -index * 7),
  }));
  const [saved] = await db.batch([
    db.prepare(`INSERT INTO performance_sources(id,company,provider,resource,config,credential,generation,googleShared)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(${guard.sql}) AND EXISTS(SELECT 1 FROM crm_accounts WHERE company=?)
      ON CONFLICT(provider,resource) DO UPDATE SET config=excluded.config,credential=excluded.credential,
      generation=excluded.generation,googleShared=excluded.googleShared,error='',attempt='',lock='' WHERE performance_sources.company=excluded.company`)
      .bind(id, company, provider, resource, JSON.stringify(config), credential, generation, Number(shared), ...guard.values, company),
    db.prepare(`DELETE FROM performance_imports WHERE source IN (SELECT id FROM performance_sources WHERE generation=?)`).bind(generation),
    db.prepare(`INSERT INTO performance_imports(source,fromDay,throughDay)
      SELECT s.id,json_extract(j.value,'$.from'),json_extract(j.value,'$.through')
      FROM performance_sources s,json_each(?) j WHERE s.generation=?`).bind(JSON.stringify(windows), generation),
    ...(!shared ? [db.prepare(`DELETE FROM performance_google_grants WHERE id=? AND EXISTS(SELECT 1 FROM performance_sources WHERE generation=?)`)
      .bind(binding.grant, generation)] : []),
  ]);
  if (!saved.meta.changes) {
    const existing = await db.prepare("SELECT company FROM performance_sources WHERE provider=? AND resource=?")
      .bind(provider, resource).first<{ company: string }>();
    throw new ProviderError(existing && existing.company !== company ? "Esta conta já está vinculada a outro cliente." :
      "A autorização mudou. Atualize a lista e tente novamente.", 409);
  }
}

export async function collectGoogle(db: D1Database, id: string, force = false) {
  const source = await db.prepare(`SELECT * FROM performance_sources WHERE id=? AND (googleShared=1 OR credential IS NOT NULL) AND ${activeClient("performance_sources.company")}`).bind(id).first<StoredSource>();
  if (!source || source.provider === "meta_ads") {
    if (force) throw new ProviderError("Fonte Google indisponível.", 404);
    return;
  }
  const { provider, resource, company } = source;
  const queued = await db.prepare("SELECT fromDay,throughDay FROM performance_imports WHERE source=? ORDER BY fromDay DESC LIMIT 1")
    .bind(id).first<{ fromDay: string; throughDay: string }>();
  const now = new Date().toISOString();
  const retryBefore = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
  const lock = new Date(Date.now() + 4 * 60_000).toISOString();
  const claim = await db.prepare(`UPDATE performance_sources SET lock=?,attempt=? WHERE id=? AND generation=? AND lock<=?
    AND ${activeClient("performance_sources.company")} AND (? OR (attempt<? AND (? OR synced<?)))`).bind(lock, now, id, source.generation, now, Number(force), queued && !source.error ? now : retryBefore, Number(!!queued), today() + "T03:00:00").run();
  if (!claim.meta.changes) {
    if (force) throw new ProviderError("Já existe uma coleta em andamento.", 409);
    return;
  }
  const generation = source.generation;
  const through = queued?.throughDay || offsetDay(today(), provider === "search_console" ? -4 : -2);
  const from = queued?.fromDay || offsetDay(through, -6);
  let sharedGeneration = "";
  try {
    let auth: OAuth;
    if (source.googleShared) {
      const shared = await agencyAuthorization(db, provider as GoogleProvider);
      sharedGeneration = shared.generation;
      auth = shared;
    } else {
      let stored: OAuth | GoogleGrant;
      try {
        stored = await decrypt(source.credential!, context(provider, resource, company)) as OAuth | GoogleGrant;
      } catch {
        throw new ProviderError("A credencial não pôde ser aberta. Confira o cofre ou reconecte a fonte.");
      }
      auth = "kind" in stored ? legacyGoogleCredentials(stored.refreshToken) : stored;
    }
    const config = JSON.parse(source.config) as SourceConfig;
    const rows = await readGoogle({ provider, resource, ...config }, auth, from, through);
    // A lease may expire before a slow run completes. Compare its token when committing.
    const saved = await db.batch([
      db.prepare(`UPDATE performance_sources SET synced=?,fromDay=CASE WHEN fromDay='' OR fromDay>? THEN ? ELSE fromDay END,
        throughDay=max(throughDay,?),lock='',error='',generation=? WHERE id=? AND generation=? AND lock=?`)
        .bind(now, from, from, through, lock, id, generation, lock),
      ...writeDays(db, id, from, through, rows, lock),
      db.prepare("DELETE FROM performance_imports WHERE source=? AND fromDay=? AND EXISTS(SELECT 1 FROM performance_sources WHERE id=? AND generation=?)")
        .bind(id, from, id, lock),
    ]);
    if (!saved[0].meta.changes) throw new ProviderError("A fonte mudou durante a coleta.", 409);
  } catch (error) {
    let problem = error instanceof ProviderError ? error : new ProviderError("Não foi possível gravar a coleta.");
    if (source.googleShared && problem.code === "authorization_required" &&
        await db.prepare("SELECT 1 FROM performance_sources WHERE id=? AND generation=? AND lock=?").bind(id, generation, lock).first()) {
      if (sharedGeneration) await expireAgencyAuthorization(db, provider as GoogleProvider, sharedGeneration);
      problem = new ProviderError(agencyReconnect, 409, "authorization_required");
    }
    await db.prepare("UPDATE performance_sources SET lock='',error=? WHERE id=? AND generation=? AND lock=?")
      .bind(problem.message, id, generation, lock).run();
    throw problem;
  }
}
export async function scheduledGoogle(db: D1Database) {
  const retryBefore = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
  const rows = await db.prepare(`SELECT id FROM performance_sources WHERE ${activeClient("performance_sources.company")} AND (credential IS NOT NULL OR
    (googleShared=1 AND EXISTS(SELECT 1 FROM performance_google_authorizations a
      WHERE a.provider=performance_sources.provider AND a.expired=0))) AND lock<=?
    AND ((attempt<? AND synced<?) OR ((error='' AND attempt<? OR attempt<?)
      AND EXISTS(SELECT 1 FROM performance_imports i WHERE i.source=performance_sources.id)))
    ORDER BY attempt,id LIMIT 4`)
    .bind(new Date().toISOString(), retryBefore, today() + "T03:00:00",
      new Date(Date.now() - 14 * 60_000).toISOString(), retryBefore).all<{ id: string }>();
  const results = await Promise.allSettled(rows.results.map(({ id }) => collectGoogle(db, id)));
  if (results.some((result) => result.status === "rejected" && !(result.reason instanceof ProviderError)))
    throw Error("Não foi possível concluir uma ou mais coletas do Google.");
  return results;
}
