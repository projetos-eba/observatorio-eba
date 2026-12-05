import { z } from "zod";
import { readJsonRequest, RequestBodyError } from "../../../../../lib/http-body";
import { fail, reply, sameOrigin } from "../../../../conteudo/server";
import { getCrmMember } from "../../../../crm/session";
import { ProviderError } from "../../../../performance/google";
import { googleReadiness, saveAgencySettings } from "../../../../performance/google-settings";

export const dynamic = "force-dynamic";
const update = z.object({
  email: z.string().trim().email().max(254),
  clientId: z.string().trim().min(1).max(500).regex(/^[\w.-]+\.apps\.googleusercontent\.com$/).optional(),
  clientSecret: z.string().trim().min(1).max(500).optional(),
  revision: z.number().int().nonnegative(),
  confirm: z.boolean().optional(),
}).strict();

export async function GET() {
  try {
    const member = await getCrmMember();
    if (!member?.admin) return fail("Acesso reservado a administradores.", member ? 403 : 401);
    return reply(await googleReadiness(member.db));
  } catch {
    return fail("Não foi possível carregar a configuração do Google.", 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const member = await getCrmMember();
    if (!member?.admin) return fail("Acesso reservado a administradores.", member ? 403 : 401);
    const input = update.safeParse(await readJsonRequest(request, 8192));
    if (!input.success) return fail("Confira o e-mail da EBA, o ID e o segredo do aplicativo.");
    return reply(await saveAgencySettings(member.db, member.id, input.data));
  } catch (error) {
    if (error instanceof ProviderError || error instanceof RequestBodyError) return fail(error.message, error.status);
    return fail("Não foi possível salvar a configuração do Google.", 503);
  }
}
