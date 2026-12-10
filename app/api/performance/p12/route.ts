import { z } from "zod";
import { readJsonRequest,RequestBodyError } from "../../../../lib/http-body";
import { fail,reply,sameOrigin } from "../../../conteudo/server";
import { getCrmMember } from "../../../crm/session";
import { offsetDay,today } from "../../../crm/model";
import { checkRange,command,dashboard,history,PerformanceError,reportId,saveP12 } from "../../../performance/p12-server";
import type { ExecutiveReport,Investigation } from "../../../performance/p12-model";

export const dynamic="force-dynamic";
const id=z.string().regex(/^[A-Za-z0-9-]{1,90}$/);
const companyKey=z.string().min(1).max(240);
function failure(error:unknown) {
  if(error instanceof PerformanceError || error instanceof RequestBodyError)return fail(error.message,error.status);
  if(error instanceof z.ZodError)return fail("Confira os campos informados.");
  return fail("Não foi possível concluir a operação de Performance.",503);
}
export async function GET(request:Request) {
  try{
    const session=await getCrmMember();
    if(!session)return fail("Entre para abrir Performance.",401);
    const q=new URL(request.url).searchParams;
    const company=(q.get("cliente")||"").slice(0,240);
    const source=(q.get("fonte")||"").slice(0,100);
    const through=q.get("ate")||today();
    const version=q.has("revisao") ? z.coerce.number().int().positive().parse(q.get("revisao")) : undefined;
    if(q.has("relatorio"))return reply({versions:await history<ExecutiveReport>(session,companyKey.parse(company),"report",id.parse(q.get("relatorio")))});
    if(q.has("investigacao"))return reply({versions:await history<Investigation>(session,companyKey.parse(company),"investigation",id.parse(q.get("investigacao")),version)});
    const period=checkRange({from:q.get("de")||offsetDay(through,-29),through});
    const data=await dashboard(session,company,source,period);
    return reply({...data,reportId:company ? await reportId(company,period) : "",
      weeks:await Promise.all(data.weeks.map(async item=>({...item,reportId:await reportId(company,{from:item.week,through:offsetDay(item.week,6)})})))});
  }catch(error){return failure(error);}
}
export async function POST(request:Request) {
  if(!sameOrigin(request))return fail("Origem inválida.",403);
  try{
    const session=await getCrmMember();
    if(!session)return fail("Entre para alterar Performance.",401);
    return reply(await saveP12(session,command.parse(await readJsonRequest(request,48000))));
  }catch(error){return failure(error);}
}
