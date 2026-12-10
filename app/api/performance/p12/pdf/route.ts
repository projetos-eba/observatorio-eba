import { z } from "zod";
import { fail } from "../../../../conteudo/server";
import { getCrmMember } from "../../../../crm/session";
import { history,PerformanceError } from "../../../../performance/p12-server";
import { executivePdf } from "../../../../performance/p12-pdf";
import type { ExecutiveReport } from "../../../../performance/p12-model";

export const dynamic="force-dynamic";
const input=z.object({company:z.string().min(1).max(240),id:z.string().regex(/^report-[0-9a-f]{44}$/),revision:z.coerce.number().int().positive()});
export async function GET(request:Request) {
  try{
    const session=await getCrmMember();
    if(!session)return fail("Entre para exportar o relatório.",401);
    const url=new URL(request.url),q=url.searchParams;
    const parsed=input.safeParse({company:q.get("cliente"),id:q.get("id"),revision:q.get("revisao")});
    if(!parsed.success)return fail("Selecione uma versão do relatório.");
    const {company,id,revision}=parsed.data;
    const item=(await history<ExecutiveReport>(session,company,"report",id,revision))[0];
    if(!item)return fail("Relatório indisponível.",404);
    if(item.data.status!=="Aprovado")return fail("A exportação está disponível após aprovar esta versão.",409);
    const file=await executivePdf(item,url.origin);
    return new Response(new Uint8Array(file),{headers:{
      "Content-Type":"application/pdf","Content-Disposition":`attachment; filename="performance-${item.revision}-${item.data.snapshot.through}.pdf"`,
      "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",
    }});
  }catch(error){
    return error instanceof PerformanceError ? fail(error.message,error.status) : fail("Não foi possível gerar o PDF.",503);
  }
}
