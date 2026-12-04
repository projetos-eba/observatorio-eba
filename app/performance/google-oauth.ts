import { env } from "cloudflare:workers";
import { z } from "zod";
import { fingerprint } from "../../lib/fingerprint";
import { decrypt, encrypt } from "../integracoes/vault";
import { googleRequest, ProviderError, type OAuth } from "./google";
import { agencyAuthorization, expireAgencyAuthorization, requireAgencySettings, saveAgencyAuthorization } from "./google-settings";
import { googleProviders, type GoogleProvider, type GoogleResource, type SourceConfig } from "./model";
export { googleProviders };
export type { GoogleProvider, GoogleResource };

export type GoogleGrant = { refreshToken: string; kind: "google" };
const scopes: Record<GoogleProvider, string> = {
  google_ads: "https://www.googleapis.com/auth/adwords",
  ga4: "https://www.googleapis.com/auth/analytics.readonly",
  search_console: "https://www.googleapis.com/auth/webmasters.readonly",
};
const network: typeof fetch = (input, init) => fetch(input, init);
const tokenUrl = "https://oauth2.googleapis.com/token";
const nonce = () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
const expiry = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const grantContext = (id: string) => "performance-google:" + id;

export function legacyGoogleCredentials(refreshToken = ""): OAuth {
  const { EBA_GOOGLE_CLIENT_ID: clientId, EBA_GOOGLE_CLIENT_SECRET: clientSecret, EBA_GOOGLE_ADS_DEVELOPER_TOKEN: developerToken } = env;
  if (!clientId || !clientSecret) throw new ProviderError("Reconecte a conta em Integrações → Google.", 409);
  return { clientId, clientSecret, developerToken, refreshToken };
}

export async function beginGoogle(db: D1Database, member: string, company: string, provider: GoogleProvider, redirect: string, shared = false) {
  const config = shared ? await requireAgencySettings(db) : null;
  const { clientId } = config || legacyGoogleCredentials();
  const state = nonce(), id = await fingerprint(state), verifier = nonce();
  const challenge = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  await db.batch([
    db.prepare("DELETE FROM performance_google_grants WHERE expires<=?").bind(new Date().toISOString()),
    db.prepare("INSERT INTO performance_google_grants(id,member,company,provider,expires,secret,agencyRevision) VALUES(?,?,?,?,?,?,?)")
      .bind(id, member, company, provider, expiry(10), await encrypt(verifier, grantContext(id)), config?.revision ?? null),
  ]);
  return "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: "code", scope: (config ? "openid email " : "") + scopes[provider],
    access_type: "offline", prompt: config ? "consent select_account" : "consent", state, code_challenge: challenge, code_challenge_method: "S256",
    ...(config ? { login_hint: config.email } : {}),
  });
}

type GrantRow = { company: string; provider: GoogleProvider; secret: string; agencyRevision: number | null };

export async function finishGoogle(db: D1Database, member: string, state: string, code: string, redirect: string) {
  const id = await fingerprint(state);
  const row = await db.prepare(`UPDATE performance_google_grants SET taken=1
    WHERE id=? AND member=? AND taken=0 AND expires>? RETURNING company,provider,secret,agencyRevision`)
    .bind(id, member, new Date().toISOString()).first<GrantRow>();
  if (!row) throw new ProviderError("A autorização expirou. Inicie a conexão novamente.", 409);
  const config = row.agencyRevision !== null ? await requireAgencySettings(db) : null;
  if (config && config.revision !== row.agencyRevision)
    throw new ProviderError("A configuração mudou durante a autorização. Tente novamente.", 409);
  const { clientId, clientSecret } = config || legacyGoogleCredentials();
  const verifier = await decrypt(row.secret, grantContext(id)) as string;
  const token = await googleRequest(tokenUrl, {
    method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect,
      client_id: clientId, client_secret: clientSecret, code_verifier: verifier }),
  }, z.object({ refresh_token: z.string().min(1), scope: z.string(), access_token: z.string().min(1).optional() }), network);
  if (!token.scope.split(/\s+/).includes(scopes[row.provider])) throw new ProviderError("Autorize o acesso solicitado para conectar a fonte.", 422);
  if (config) {
    if (!token.access_token) throw new ProviderError("Não foi possível verificar o e-mail da agência.", 422, "wrong_account");
    const identity = await googleRequest("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: "Bearer " + token.access_token },
    }, z.object({ email: z.string(), email_verified: z.boolean() }), network);
    if (!identity.email_verified || identity.email.toLowerCase() !== config.email)
      throw new ProviderError("Entre com o e-mail oficial da EBA.", 422, "wrong_account");
    await saveAgencyAuthorization(db, row.provider, config.revision, token.refresh_token);
    return { provider: row.provider, company: row.company };
  }
  const ticket = nonce(), key = await fingerprint(ticket);
  await db.batch([
    db.prepare("DELETE FROM performance_google_grants WHERE id=?").bind(id),
    db.prepare("INSERT INTO performance_google_grants(id,member,company,provider,expires,secret,taken) VALUES(?,?,?,?,?,?,2)")
      .bind(key, member, row.company, row.provider, expiry(15), await encrypt(token.refresh_token, grantContext(key))),
  ]);
  return { ticket };
}

export async function getGoogleGrant(db: D1Database, member: string, ticket: string) {
  const id = await fingerprint(ticket);
  const row = await db.prepare("SELECT company,provider,secret FROM performance_google_grants WHERE id=? AND member=? AND taken=2 AND expires>?")
    .bind(id, member, new Date().toISOString()).first<GrantRow>();
  if (!row) throw new ProviderError("Inicie uma nova autorização pelo Google.", 409);
  return { id, company: row.company, provider: row.provider, refreshToken: await decrypt(row.secret, grantContext(id)) as string };
}

type Selection = { id: string; manager: string };
export async function sharedGoogleResources(db: D1Database, provider: GoogleProvider, selected?: Selection) {
  const auth = await agencyAuthorization(db, provider);
  try {
    return { resources: await googleResources(provider, auth, selected), generation: auth.generation };
  } catch (error) {
    if (error instanceof ProviderError && error.code === "authorization_required")
      await expireAgencyAuthorization(db, provider, auth.generation);
    throw error;
  }
}

export async function googleResources(provider: GoogleProvider, auth: OAuth, selected?: Selection): Promise<GoogleResource[]> {
  const token = await googleRequest(tokenUrl, {
    method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", client_id: auth.clientId,
      client_secret: auth.clientSecret, refresh_token: auth.refreshToken }),
  }, z.object({ access_token: z.string().min(1) }), network);
  const headers: Record<string, string> = { Authorization: "Bearer " + token.access_token };
  if (provider === "search_console") {
    const sites = await googleRequest("https://www.googleapis.com/webmasters/v3/sites", { headers }, z.object({
      siteEntry: z.array(z.object({ siteUrl: z.string(), permissionLevel: z.string() })).default([]),
    }), network);
    return sites.siteEntry.filter(({ permissionLevel }) => ["siteOwner","siteFullUser","siteRestrictedUser"].includes(permissionLevel))
      .map(({ siteUrl }) => ({ resource: siteUrl, name: siteUrl }));
  }
  if (provider === "ga4") {
    const rows: GoogleResource[] = [];
    let page = "";
    const seen = new Set<string>();
    do {
      seen.add(page);
      const url = "https://analyticsadmin.googleapis.com/v1alpha/accountSummaries?" + new URLSearchParams({ pageSize: "200", ...(page ? { pageToken: page } : {}) });
      const accounts = await googleRequest(url, { headers }, z.object({
        nextPageToken: z.string().optional(),
        accountSummaries: z.array(z.object({ propertySummaries: z.array(z.object({
          property: z.string().regex(/^properties\/\d+$/), displayName: z.string(),
        })).default([]) })).default([]),
      }), network);
      rows.push(...accounts.accountSummaries.flatMap(a => a.propertySummaries.map(p => ({ resource: p.property.split("/")[1], name: p.displayName }))));
      page = accounts.nextPageToken || "";
      if (selected && rows.some(r => r.resource === selected.id)) break;
      if (!selected && rows.length >= 400) break;
    } while (page && seen.size < 10 && !seen.has(page));
    return rows;
  }
  if (auth.developerToken) headers["developer-token"] = auth.developerToken;
  headers["Content-Type"] = "application/json";
  const base = "https://googleads.googleapis.com/v26/customers";
  const accessible = await googleRequest(base + ":listAccessibleCustomers", { headers }, z.object({
    resourceNames: z.array(z.string().regex(/^customers\/\d{10}$/)).default([]),
  }), network);
  const ids = accessible.resourceNames.map(n => n.split("/")[1]);
  const customer = z.object({ id: z.string().regex(/^\d{10}$/), descriptiveName: z.string().optional(),
    currencyCode: z.string().regex(/^[A-Z]{3}$/).optional(), manager: z.boolean().optional() });
  async function search(id: string, manager: string, query: string) {
    return googleRequest(base + "/" + id + "/googleAds:search", { method: "POST", headers: {
      ...headers, ...(manager ? { "login-customer-id": manager } : {}),
    }, body: JSON.stringify({ query }) }, z.object({
      results: z.array(z.object({ customer: customer.optional(), customerClient: customer.optional() })).default([]),
    }), network);
  }
  const row = (c: z.infer<typeof customer>, manager?: string) => ({ resource: c.id, name: c.descriptiveName || c.id, currency: c.currencyCode, manager });
  if (selected) {
    if (!ids.includes(selected.manager || selected.id)) return [];
    const result = await search(selected.id, selected.manager, "SELECT customer.id,customer.descriptive_name,customer.currency_code,customer.manager FROM customer");
    return result.results.flatMap(({ customer: c }) => c && !c.manager && c.currencyCode ? [row(c, selected.manager)] : []);
  }
  const batches = await Promise.allSettled(ids.slice(0, 12).map(async id => {
    const result = await search(id, "", "SELECT customer.id,customer.descriptive_name,customer.currency_code,customer.manager FROM customer");
    const c = result.results[0]?.customer;
    if (!c) return [];
    if (!c.manager) return [row(c)];
    const clients = await search(id, id, "SELECT customer_client.id,customer_client.descriptive_name,customer_client.currency_code,customer_client.manager FROM customer_client WHERE customer_client.manager = FALSE LIMIT 100");
    return clients.results.flatMap(({ customerClient: child }) => child ? [row(child, id)] : []);
  }));
  const explorer = batches.find(batch => batch.status === "rejected" && batch.reason instanceof ProviderError && batch.reason.code === "ads_explorer");
  if (explorer && explorer.status === "rejected" && batches.every(batch => batch.status === "rejected")) throw explorer.reason;
  if (batches.length && batches.every(b => b.status === "rejected")) throw new ProviderError("Não foi possível listar contas Google Ads. Confira o acesso ao Google Ads API.", 422);
  return batches.flatMap(b => b.status === "fulfilled" ? b.value : []);
}

export const resourceConfig = ({ name, currency, manager }: GoogleResource): SourceConfig => ({ name, currency, manager });
