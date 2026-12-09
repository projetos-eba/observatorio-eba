import { z } from "zod";
import { canAccessBrand, getCrmMember } from "../../crm/session";
import { fail, reply, sameOrigin } from "../../conteudo/server";
import { LibraryError } from "../../conteudo/biblioteca/server";
import { readJsonRequest, RequestBodyError } from "../../../lib/http-body";
import { radarId } from "../../../lib/radar-store";
import { detail, materialOrigin, RadarError, radarFeed, readInsights, resolveOrigin, originSchema, saveInsight, saveReference } from "../../radar/flow-server";

export const dynamic = "force-dynamic";
function failure(error: unknown) {
  if (error instanceof RadarError || error instanceof RequestBodyError || error instanceof LibraryError) return fail(error.message,error.status);
  if (error instanceof z.ZodError) return fail("Confira os campos antes de continuar.");
  return fail("Não foi possível concluir a operação no Radar.",503);
}
export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para abrir o Radar.",401);
    if (!await canAccessBrand(session,"eba")) return fail("Radar indisponível para esta marca.",403);
    const params = new URL(request.url).searchParams;
    if (params.has("ata")) {
      const origin=originSchema.parse({kind:"minute",id:params.get("ata"),scope:params.get("conta"),version:Number(params.get("versao"))});
      const source=await resolveOrigin(session,origin);
      return source ? reply({origin,title:source.title}) : fail("Ata indisponível.",404);
    }
    if (params.has("novidade")) return reply(await detail(session,radarId.parse(params.get("novidade"))));
    if (params.has("material")) return reply(await materialOrigin(session,radarId.parse(params.get("material"))));
    if (params.get("vista")==="insights") return reply({ items:await readInsights(session) });
    return reply(await radarFeed(session.db,params));
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.",403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para alterar o Radar.",401);
    if (!await canAccessBrand(session,"eba")) return fail("Radar indisponível para esta marca.",403);
    const raw = await readJsonRequest(request);
    return reply(raw && typeof raw === "object" && "action" in raw && raw.action === "insight"
      ? await saveInsight(session,raw) : await saveReference(session,raw));
  } catch (error) { return failure(error); }
}
