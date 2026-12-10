import { env } from "cloudflare:workers";
import { z } from "zod";
import { readJsonRequest,RequestBodyError } from "../../../../lib/http-body";
import { getCrmMember } from "../../../crm/session";
import { fail,reply,sameOrigin } from "../../../conteudo/server";
import { modelKinds,modelSchema,type ModelKind } from "../../../configuracoes/template-model";
import { allowedSetup,isAdminWrite } from "../../../configuracoes/server";

export const dynamic="force-dynamic";
const saveSchema=z.object({kind:z.enum(modelKinds),revision:z.number().int().min(0),command:z.string().uuid(),value:modelSchema.nullable()}).strict();

export async function GET(){
  try{
    const session=await getCrmMember();
    if(!session)return fail("Entre para consultar modelos.",401);
    const access=await allowedSetup(session);
    const kinds:ModelKind[]=modelKinds.filter(kind=>kind==="piece"?access.roles.includes("Conteúdo"):
      kind==="sequence"?access.roles.includes("Comercial"):true);
    const rows=await session.db.prepare(`SELECT m.kind,m.revision,m.document,c.name author,m.at FROM workspace_model_versions m
      JOIN crm_members c ON c.id=m.author WHERE m.kind IN (SELECT value FROM json_each(?))
      AND NOT EXISTS(SELECT 1 FROM workspace_model_versions n WHERE n.kind=m.kind AND n.revision>m.revision)`)
      .bind(JSON.stringify(kinds)).all<{kind:ModelKind;revision:number;document:string;author:string;at:string}>();
    return reply({items:rows.results.map(({document,...row})=>({...row,value:JSON.parse(document)})),kinds});
  }catch{return fail("Não foi possível carregar modelos.",503);}
}

export async function POST(request:Request){
  if(!sameOrigin(request))return fail("Origem inválida.",403);
  try{
    const session=await getCrmMember();
    if(!session)return fail("Entre para editar modelos.",401);
    if(!session.admin)return fail("A revisão dos modelos requer administração.",403);
    const {kind,revision,value,command}=saveSchema.parse(await readJsonRequest(request,56000));
    if(value && value.kind!==kind)return fail("O modelo não pertence a este formulário.");
    const document=JSON.stringify(value), {db,id}=session;
    const result=await db.prepare(`INSERT INTO workspace_model_versions (kind,revision,document,command,author,at)
      SELECT ?,?,?,?,?,? WHERE (coalesce((SELECT max(revision) FROM workspace_model_versions WHERE kind=?),0)=?)
      AND (${isAdminWrite} OR ?=1) ON CONFLICT DO NOTHING`)
      .bind(kind,revision+1,document,command,id,new Date().toISOString(),kind,revision,id,Number(env.EBA_DEV_ADMIN===id)).run();
    if(result.meta.changes)return reply({ok:true,revision:revision+1});
    const old=await db.prepare("SELECT kind,revision,document,author FROM workspace_model_versions WHERE command=?").bind(command)
      .first<{kind:string;revision:number;document:string;author:string}>();
    return old?.kind===kind && old.document===document && old.author===id && old.revision===revision+1 ?
      reply({ok:true,revision:old.revision}) : fail("O modelo mudou em outra sessão. Recarregue e confira.",409);
  }catch(error){return error instanceof RequestBodyError ? fail(error.message,error.status) : error instanceof z.ZodError ?
    fail("Confira os campos do modelo.") : fail("Não foi possível salvar o modelo.",503);}
}
