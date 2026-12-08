import { saveEditorial } from "../../conteudo/route";
import { readSpaceJson, reply, spaceRequest } from "../../../meu-espaco/server";
import { actionSchema, createProjectAction, editPlan, planEditSchema, projectPlan } from "../../../projetos/actions";
import { uuid } from "../../../projetos/contract";

export const dynamic = "force-dynamic";
export function POST(request: Request) {
  return spaceRequest(request,async session=>reply(await createProjectAction(session,request,
    actionSchema.parse(await readSpaceJson(request)),saveEditorial),201));
}
export function GET(request: Request) {
  return spaceRequest(request,async (session,query)=>reply(await projectPlan(session,uuid.parse(query.get("id")),uuid.parse(query.get("project")))));
}
export function PATCH(request: Request) {
  return spaceRequest(request,async session=>reply(await editPlan(session,planEditSchema.parse(await readSpaceJson(request)))));
}
