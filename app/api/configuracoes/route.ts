import { z } from "zod";
import { readJsonRequest,RequestBodyError } from "../../../lib/http-body";
import { getCrmMember,type WorkspaceSession } from "../../crm/session";
import { fail,reply,sameOrigin } from "../../conteudo/server";
import { activeClient } from "../../lixeira/server";
import { densityOptions,destinations,noticeKinds,roles } from "../../configuracoes/model";
import { accessView,allowedSetup,isAdminWrite,readSetup,setupView } from "../../configuracoes/server";

export const dynamic="force-dynamic";
const id=z.string().trim().min(1).max(180);
const scope=z.enum(["admin","account","brand"]);
const destination=z.custom<typeof destinations[number]["id"]>(value=>destinations.some(row=>row.id===value));
const notice=z.custom<typeof noticeKinds[number]["id"]>(value=>noticeKinds.some(row=>row.id===value));
const setup=z.object({theme:z.literal("Adaptive Lime"),density:z.enum(densityOptions),start:destination,
  shortcuts:z.array(destination).max(5),notices:z.array(notice).max(noticeKinds.length),role:z.enum(roles),guide:z.enum(["active","paused"])}).strict();
const key=z.string().uuid();
const requestBody=z.discriminatedUnion("action",[
  z.object({action:z.literal("preferences"),value:setup,revision:z.number().int().nonnegative(),command:key}).strict(),
  z.object({action:z.literal("access"),operation:z.enum(["grant","revoke"]),member:id,scope,target:z.string().trim().max(190),command:key}).strict(),
]);

export async function GET(request:Request){
  try{
    const session=await getCrmMember();
    if(!session)return fail("Entre para abrir Configurações.",401);
    const query=new URL(request.url).searchParams;
    if(query.get("vista")==="equipe"){
      if(!session.admin)return fail("Equipe e acessos requer administração.",403);
      const member=id.parse(query.get("membro")||session.id);
      const page=z.coerce.number().int().min(1).max(5000).parse(query.get("pagina")||1);
      return reply(await accessView(session,member,page));
    }
    return reply(await setupView(session,query.get("vista")==="preferencias"));
  }catch(error){return error instanceof z.ZodError ? fail("Confira os filtros.") : fail("Não foi possível carregar Configurações.",503);}
}

export async function POST(request:Request){
  if(!sameOrigin(request))return fail("Origem inválida.",403);
  try{
    const session=await getCrmMember();
    if(!session)return fail("Entre para alterar Configurações.",401);
    const input=requestBody.parse(await readJsonRequest(request,12000));
    if(input.action==="access"){
      if(!session.admin)return fail("Equipe e acessos requer administração.",403);
      return await saveAccess(session,input);
    }
    const {value,revision,command}=input;
    const allowed=await allowedSetup(session);
    if(!allowed.destinations.includes(value.start)||value.shortcuts.some(item=>!allowed.destinations.includes(item))||!allowed.roles.includes(value.role))
      return fail("O destino ou papel não está disponível no seu acesso.");
    const document=JSON.stringify({...value,shortcuts:[...new Set(value.shortcuts)],notices:[...new Set(value.notices)]});
    const {db,id}=session,when=new Date().toISOString();
    const changed=await (revision ?
      db.prepare("UPDATE workspace_setup SET document=?,revision=revision+1,command=?,updated=? WHERE member=? AND revision=? AND command<>?")
        .bind(document,command,when,id,revision,command) :
      db.prepare("INSERT INTO workspace_setup (member,document,revision,command,updated) VALUES(?,?,1,?,?) ON CONFLICT(member) DO NOTHING")
        .bind(id,document,command,when)).run();
    if(changed.meta.changes)return reply({ok:true,revision:revision+1});
    const prior=await readSetup(session);
    return prior.command===command && JSON.stringify(prior.value)===document ? reply({ok:true,revision:prior.revision}) :
      fail("As preferências mudaram em outra sessão. Recarregue e confira.",409);
  }catch(error){return error instanceof RequestBodyError ? fail(error.message,error.status) :
    error instanceof z.ZodError ? fail("Confira os campos preenchidos.") : fail("Não foi possível salvar em Configurações.",503);}
}

type AccessInput=Extract<z.infer<typeof requestBody>,{action:"access"}>;
async function saveAccess(session:WorkspaceSession,input:AccessInput){
  const {db,id:author}=session;
  const {operation,member,scope,target,command}=input;
  if(member===author && scope==="admin")return fail("Peça a outro administrador para alterar sua própria administração.",403);
  if(scope==="admin" && target || scope==="account" && !target || scope==="brand" && target!=="eba" && !/^conta:.+/.test(target))
    return fail("Selecione um destino válido.");
  const prior=()=>db.prepare("SELECT member,scope,target,action,author FROM workspace_access_events WHERE command=?").bind(command)
    .first<{member:string;scope:string;target:string;action:string;author:string}>();
  const receipt=(row:NonNullable<Awaited<ReturnType<typeof prior>>>)=>row.author===author && row.member===member && row.scope===scope &&
    row.target===target && row.action===operation ? reply({ok:true}) : fail("Este pedido já foi usado para outra alteração.",409);
  const existing=await prior();
  if(existing)return receipt(existing);
  const time=new Date().toISOString();
  const authorized=`(${isAdminWrite} OR ?=1)`;
  // The local Access bypass exists only in the development environment's session provider.
  const {env}=await import("cloudflare:workers");
  const bypass=Number(env.EBA_DEV_ADMIN===author);
  const unused="NOT EXISTS(SELECT 1 FROM workspace_access_events WHERE command=?)";
  const valid=scope==="admin" || target==="eba" && scope==="brand" ? {sql:"1=1",args:[]} :
    scope==="account" ? {sql:`EXISTS(SELECT 1 FROM crm_accounts a WHERE a.company=? AND ${activeClient("a.company")})`,args:[target]} :
    {sql:`EXISTS(SELECT 1 FROM crm_companies c WHERE c.id=? AND ${activeClient("c.id")})`,args:[target.slice(6)]};
  const update=operation==="grant" ?
    db.prepare(`INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt)
      SELECT ?,?,?,?,? WHERE ${authorized} AND ${unused} AND ${valid.sql} AND EXISTS(SELECT 1 FROM crm_members WHERE id=?)
      ON CONFLICT(member,scope,target) DO NOTHING`).bind(member,scope,target,author,time,author,bypass,command,...valid.args,member) :
    db.prepare(`DELETE FROM workspace_permissions WHERE member=? AND scope=? AND target=? AND ${authorized} AND ${unused}
      AND (scope<>'admin' OR EXISTS(SELECT 1 FROM workspace_permissions p WHERE p.scope='admin' AND p.target='' AND p.member<>?))`)
      .bind(member,scope,target,author,bypass,command,member);
  const [result]=await db.batch([update, db.prepare(`INSERT INTO workspace_access_events(command,member,scope,target,action,author,at)
    SELECT ?,?,?,?,?,?,? WHERE changes()=1`).bind(command,member,scope,target,operation,author,time)]);
  if(result.meta.changes)return reply({ok:true});
  const received=await prior();
  return received ? receipt(received) : fail("O acesso já está nesse estado, o destino mudou ou a operação ficou indisponível.",409);
}
