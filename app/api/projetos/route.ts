import { projectCommand, uuid } from "../../projetos/contract";
import { changeProject, projectDetail, projectList } from "../../projetos/server";
import { readSpaceJson, reply, spaceRequest } from "../../meu-espaco/server";

export const dynamic = "force-dynamic";
export function GET(request: Request) {
  return spaceRequest(request,async (session,query) => reply(query.has("id")
    ? await projectDetail(session,uuid.parse(query.get("id"))) : await projectList(session,query)));
}
export function POST(request: Request) {
  return spaceRequest(request,async session=>reply(await changeProject(session,projectCommand.parse(await readSpaceJson(request)))));
}
