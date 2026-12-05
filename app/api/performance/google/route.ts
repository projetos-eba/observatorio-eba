import { z } from "zod";
import { readJsonRequest, RequestBodyError } from "../../../../lib/http-body";
import { fail, reply, sameOrigin } from "../../../conteudo/server";
import { getCrmMember } from "../../../crm/session";
import { queueGoogle } from "../../../performance/collection";
import { beginGoogle, getGoogleGrant, googleProviders, googleResources, legacyGoogleCredentials, resourceConfig, sharedGoogleResources } from "../../../performance/google-oauth";
import { ProviderError } from "../../../performance/google";

import { archiveConflictMessage, isArchiveConflict, itemArchived } from "../../../lixeira/server";

export const dynamic = "force-dynamic";
const company = z.string().min(1).max(180);
const provider = z.enum(googleProviders);
const resourceInput = { resource: z.string().trim().min(1).max(350), manager: z.string().regex(/^(\d{10})?$/).optional() };
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("authorize"), provider, company: company.optional() }),
  z.object({ action: z.literal("link"), provider, company, ...resourceInput }),
  z.object({ action: z.literal("start"), provider, company }),
  z.object({ action: z.literal("activate"), ...resourceInput }),
]);

function googleTicket(request: Request) {
  return request.headers.get("Cookie")?.match(/(?:^|;\s*)eba_google_grant=([a-f0-9]{64})(?:;|$)/)?.[1] || "";
}

export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session?.admin) return fail("Acesso reservado a administradores.", session ? 403 : 401);
    const view = new URL(request.url).searchParams;
    if (view.has("provider")) {
      const selected = provider.safeParse(view.get("provider"));
      if (!selected.success) return fail("Selecione um serviço Google.");
      const { resources } = await sharedGoogleResources(session.db, selected.data);
      const links = await session.db.prepare("SELECT resource,company FROM performance_sources WHERE provider=?")
        .bind(selected.data).all<{ resource: string; company: string }>();
      const clients = new Map(links.results.map(row => [row.resource, row.company]));
      return reply({ resources: resources.map(row => ({ ...row, linkedCompany: clients.get(row.resource) })) });
    }
    const ticket = googleTicket(request);
    if (!ticket) return reply({ resources: [] });
    const grant = await getGoogleGrant(session.db, session.id, ticket);
    return reply({
      provider: grant.provider, company: grant.company,
      resources: await googleResources(grant.provider, legacyGoogleCredentials(grant.refreshToken)),
    });
  } catch (error) {
    return error instanceof ProviderError ? reply({ error: error.message, code: error.code }, error.status) : fail("Não foi possível listar os recursos Google.", 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session?.admin) return fail("Acesso reservado a administradores.", session ? 403 : 401);
    const parsed = command.safeParse(await readJsonRequest(request));
    if (!parsed.success) return fail("Confira os dados da conexão.");
    const input = parsed.data;
    if ("company" in input && input.company && await itemArchived(session.db, { kind: "client", scope: "", target: input.company }))
      return fail(archiveConflictMessage, 409);
    if ("company" in input && input.company && !await session.db.prepare("SELECT 1 FROM crm_accounts WHERE company=?").bind(input.company).first())
      return fail("Cliente indisponível.", 404);
    if (input.action === "start" || input.action === "authorize") {
      const redirect = new URL("/api/performance/google/callback", request.url).href;
      return reply({ authorizationUrl: await beginGoogle(session.db, session.id, input.company || "", input.provider, redirect, input.action === "authorize") });
    }
    const grant = input.action === "activate" ? await getGoogleGrant(session.db, session.id, googleTicket(request)) : null;
    const service = input.action === "link" ? input.provider : grant!.provider;
    const target = input.action === "link" ? input.company : grant!.company;
    if (await itemArchived(session.db, { kind: "client", scope: "", target })) return fail(archiveConflictMessage, 409);
    if (service === "google_ads" && !/^\d{10}$/.test(input.resource)) return fail("Conta Google Ads inválida.");
    const selected = { id: input.resource, manager: input.manager || "" };
    const shared = input.action === "link" ? await sharedGoogleResources(session.db, service, selected) : null;
    const resources = shared?.resources ?? await googleResources(service, legacyGoogleCredentials(grant!.refreshToken), selected);
    const resource = resources.find(r => r.resource === selected.id && (r.manager || "") === selected.manager);
    if (!resource) return fail("Esta conta não está disponível. Confira o acesso concedido pelo cliente.", 422);
    await queueGoogle(session.db, {
      company: target, provider: service, resource: resource.resource, config: resourceConfig(resource),
    }, shared ? { authorization: shared.generation } : { refreshToken: grant!.refreshToken, grant: grant!.id, member: session.id });
    if (shared) return reply({ ok: true }, 202);
    const response = reply({ ok: true }, 202);
    response.headers.set("Set-Cookie", "eba_google_grant=; Path=/api/performance/google; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
    return response;
  } catch (error) {
    if (isArchiveConflict(error)) return fail(archiveConflictMessage, 409);
    return error instanceof ProviderError || error instanceof RequestBodyError
      ? fail(error.message, error.status) : fail("Não foi possível ativar a fonte.", 503);
  }
}
