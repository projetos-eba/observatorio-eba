import { env } from "cloudflare:workers";
import { z } from "zod";
import { decrypt, encrypt } from "../integracoes/vault";
import { ProviderError } from "./google";
import { googleProviders, type GoogleProvider, type GoogleSetup } from "./model";

const settingsContext = "performance-google:agency-settings";
const setupCredentials = z.object({ clientId: z.string().min(1), clientSecret: z.string().min(1) });
type Settings = z.infer<typeof setupCredentials> & { email: string; revision: number; updatedAt: string };
type SettingsRow = { email: string; revision: number; updatedAt: string; credential: string };
type Authorization = { generation: string; clientId: string; clientSecret: string; refreshToken: string };
type Update = { email: string; clientId?: string; clientSecret?: string; revision: number; confirm?: boolean };

const vaultReady = () => /^[a-f0-9]{64}$/i.test(env.EBA_INTEGRATION_KEY || "");
const tokenContext = (provider: GoogleProvider) => "performance-google:agency-token:" + provider;
export const agencyReconnect = "Autorize novamente este serviço em Integrações → Google.";

async function settingsRow(db: D1Database) {
  return db.prepare("SELECT email,revision,updatedAt,credential FROM performance_google_settings WHERE id=1").first<SettingsRow>();
}

export async function agencySettings(db: D1Database): Promise<Settings | null> {
  const row = await settingsRow(db);
  if (!row) return null;
  try {
    const credentials = setupCredentials.parse(await decrypt(row.credential, settingsContext));
    return { ...credentials, email: row.email, revision: row.revision, updatedAt: row.updatedAt };
  } catch {
    throw new ProviderError("Não foi possível abrir a configuração da agência. Confira o cofre de integrações.");
  }
}

export async function requireAgencySettings(db: D1Database) {
  const current = await agencySettings(db);
  if (!current) throw new ProviderError("Configure o Google em Configuração da agência.", 409);
  return current;
}

export async function googleReadiness(db: D1Database): Promise<GoogleSetup> {
  const [settings, grants] = await db.batch<{ email: string; revision: number; updatedAt: string; provider: GoogleProvider; expired: number }>([
    db.prepare("SELECT email,revision,updatedAt FROM performance_google_settings WHERE id=1"),
    db.prepare("SELECT provider,expired FROM performance_google_authorizations"),
  ]);
  const current = settings.results[0];
  return {
    configured: Boolean(current), vault: vaultReady(), email: current?.email || "", revision: current?.revision || 0,
    updatedAt: current?.updatedAt || "",
    services: Object.fromEntries(googleProviders.map(provider => {
      const grant = grants.results.find(row => row.provider === provider);
      return [provider, grant ? (grant.expired ? "expired" : "authorized") : "pending"];
    })) as GoogleSetup["services"],
  };
}

export async function saveAgencySettings(db: D1Database, member: string, input: Update) {
  if (!vaultReady()) throw new ProviderError("O cofre do Hub está indisponível. Fale com o administrador da infraestrutura.");
  const old = await agencySettings(db);
  if ((old?.revision || 0) !== input.revision) throw new ProviderError("A configuração mudou. Recarregue a página e tente novamente.", 409);
  const email = input.email.toLowerCase();
  const clientId = input.clientId || old?.clientId;
  const clientSecret = input.clientSecret || old?.clientSecret;
  if (!clientId || !clientSecret || (clientId !== old?.clientId && !input.clientSecret))
    throw new ProviderError("Informe o ID e o segredo do aplicativo criado no Google Cloud.", 422);
  const replaced = !!old && (old.email !== email || old.clientId !== clientId);
  if (replaced && !input.confirm) {
    const existing = await db.prepare(`SELECT provider FROM performance_google_authorizations
      UNION SELECT provider FROM performance_sources WHERE googleShared=1`).all<{ provider: GoogleProvider }>();
    const services = googleProviders.filter(provider => existing.results.some(row => row.provider === provider));
    return { confirmationRequired: true as const, services };
  }
  const credential = await encrypt({ clientId, clientSecret }, settingsContext);
  const revision = input.revision + 1;
  const updatedAt = new Date().toISOString();
  const saved = old
    ? db.prepare("UPDATE performance_google_settings SET email=?,credential=?,revision=?,updatedAt=?,updatedBy=? WHERE id=1 AND revision=?")
      .bind(email, credential, revision, updatedAt, member, input.revision)
    : db.prepare("INSERT INTO performance_google_settings(id,email,credential,revision,updatedAt,updatedBy) VALUES(1,?,?,?,?,?) ON CONFLICT(id) DO NOTHING")
      .bind(email, credential, revision, updatedAt, member);
  // Guard all side effects with the exact ciphertext written by this request.
  const guard = "EXISTS(SELECT 1 FROM performance_google_settings WHERE id=1 AND credential=?)";
  const [result] = await db.batch([
    saved,
    db.prepare(`INSERT INTO integration_audit(id,brand,provider,resource,action,author,at)
      SELECT ?,'eba','google_oauth','agency',?,?,? WHERE ${guard}`)
      .bind(crypto.randomUUID(), replaced ? "replace" : old ? "update" : "configure", member, updatedAt, credential),
    ...(replaced ? [
      db.prepare(`DELETE FROM performance_google_authorizations WHERE ${guard}`).bind(credential),
      db.prepare(`UPDATE performance_sources SET generation=?, lock='',attempt='',error='' WHERE googleShared=1 AND ${guard}`)
        .bind(crypto.randomUUID(), credential),
    ] : []),
  ]);
  if (!result.meta.changes) throw new ProviderError("A configuração mudou. Recarregue a página e tente novamente.", 409);
  return { confirmationRequired: false as const, settings: await googleReadiness(db) };
}

export async function saveAgencyAuthorization(db: D1Database, provider: GoogleProvider, revision: number, refreshToken: string) {
  const credential = await encrypt(refreshToken, tokenContext(provider));
  const [saved] = await db.batch([
    db.prepare(`INSERT INTO performance_google_authorizations(provider,credential,generation,authorizedAt)
      SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM performance_google_settings WHERE id=1 AND revision=?)
      ON CONFLICT(provider) DO UPDATE SET credential=excluded.credential,generation=excluded.generation,authorizedAt=excluded.authorizedAt,expired=0`)
      .bind(provider, credential, crypto.randomUUID(), new Date().toISOString(), revision),
    db.prepare(`UPDATE performance_sources SET generation=?,attempt='',lock='',error='' WHERE provider=? AND googleShared=1
      AND EXISTS(SELECT 1 FROM performance_google_authorizations WHERE provider=? AND credential=?)`)
      .bind(crypto.randomUUID(), provider, provider, credential),
  ]);
  if (!saved.meta.changes) throw new ProviderError("A configuração mudou durante a autorização. Tente novamente.", 409);
}

export async function agencyAuthorization(db: D1Database, provider: GoogleProvider): Promise<Authorization> {
  const row = await db.prepare(`SELECT a.generation,a.credential,a.expired,s.credential settings
    FROM performance_google_authorizations a JOIN performance_google_settings s ON s.id=1 WHERE a.provider=?`)
    .bind(provider).first<{ generation: string; credential: string; expired: number; settings: string }>();
  if (!row || row.expired) throw new ProviderError(agencyReconnect, 409, "authorization_required");
  try {
    const settings = setupCredentials.parse(await decrypt(row.settings, settingsContext));
    const refreshToken = z.string().min(1).parse(await decrypt(row.credential, tokenContext(provider)));
    return { ...settings, refreshToken, generation: row.generation };
  } catch {
    throw new ProviderError("Não foi possível abrir a autorização do Google. Confira o cofre de integrações.");
  }
}

export async function expireAgencyAuthorization(db: D1Database, provider: GoogleProvider, generation: string) {
  await db.prepare("UPDATE performance_google_authorizations SET expired=1 WHERE provider=? AND generation=?")
    .bind(provider, generation).run();
}
