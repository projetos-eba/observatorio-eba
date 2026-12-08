import { z } from "zod";
import { readJsonRequest, RequestBodyError } from "../../../lib/http-body";
import { fail, reply, sameOrigin } from "../../conteudo/server";
import { getCrmMember } from "../../crm/session";
import { recordKinds } from "../../workspace/records";
import { readRecovery, resolveRecord, saveRecordPreference } from "../../workspace/records.server";

export const dynamic = "force-dynamic";

const reference = z.object({
  kind: z.enum(recordKinds),
  id: z.string().trim().min(1).max(180),
  scope: z.string().max(246),
});
const command = z.discriminatedUnion("action", [
  reference.extend({action:z.literal("favorite"),favorite:z.boolean()}).strict(),
  reference.extend({action:z.literal("open")}).strict(),
]);

export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para abrir seus atalhos.",401);
    const query = new URL(request.url).searchParams;
    if (!query.has("id")) return reply(await readRecovery(session));
    const parsed = reference.safeParse(Object.fromEntries(query));
    if (!parsed.success) return fail("Confira o registro.");
    const item = await resolveRecord(session,parsed.data);
    return item ? reply(item) : fail("Registro indisponível.",404);
  } catch {
    return fail("Não foi possível abrir seus atalhos.",503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.",403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para alterar seus atalhos.",401);
    const parsed = command.safeParse(await readJsonRequest(request,4096));
    if (!parsed.success) return fail("Confira o registro.");
    const item = parsed.data;
    const saved = await saveRecordPreference(session,item,item.action === "favorite" ? {favorite:item.favorite} : {opened:new Date().toISOString()});
    return saved ? reply({ok:true}) : fail("Registro indisponível.",404);
  } catch (error) {
    if (error instanceof RequestBodyError) return fail(error.message,error.status);
    return fail("Não foi possível salvar seu atalho.",503);
  }
}
