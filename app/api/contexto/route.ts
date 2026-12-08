import { z } from "zod";
import { linkCommand, recordRefSchema, uuid } from "../../projetos/contract";
import { changeLink, readContext } from "../../projetos/server";
import { readSpaceJson, reply, spaceRequest } from "../../meu-espaco/server";
import { recordKinds } from "../../workspace/records";

export const dynamic = "force-dynamic";
export function GET(request: Request) {
  return spaceRequest(request,async (session,params)=>{
    const ref=recordRefSchema.parse({kind:params.get("kind"),id:params.get("id"),scope:params.get("scope") ?? ""});
    const only=z.enum(recordKinds).optional().parse(params.get("tipo") || undefined);
    const project=uuid.optional().parse(params.get("project") || undefined);
    return reply(await readContext(session,ref,params.get("q") ?? "",only,project));
  });
}
export function PUT(request: Request) {
  return spaceRequest(request,async session=>reply(await changeLink(session,linkCommand.parse(await readSpaceJson(request)))));
}
