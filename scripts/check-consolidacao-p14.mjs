import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {fileURLToPath} from "node:url";
import {runtime,migrate,requests,auth,origin} from "./check-performance-p12.mjs";

export const admin="p14-admin",operator="p14-operator",guest="p14-guest",client="clinica horizonte",other="studio forma";
export const setup="/api/configuracoes",models=setup+"/modelos";
export async function seedSettings(db){
  await db.batch([
    db.prepare("INSERT INTO crm_members(id,name) VALUES (?,'Camila Rocha'),(?,'Mariana Gomes'),(?,'Luís Andrade')").bind(admin,operator,guest),
    db.prepare("INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt) VALUES (?,'admin','',?,CURRENT_TIMESTAMP)").bind(admin,admin),
    db.prepare("INSERT INTO crm_companies(id,name) VALUES (?,'Clínica Horizonte'),(?,'Studio Forma')").bind(client,other),
    db.prepare("INSERT INTO crm_accounts(company,since) VALUES (?,date('now')),(?,date('now'))").bind(client,other),
    db.prepare("INSERT INTO carteira_profiles(company,data) VALUES (?,?)").bind(client,JSON.stringify({company:client,
      niche:"Saúde",stage:"Posicionar",situation:"Atualizar presença local",service:"Conteúdo",cycle:"Mensal",
      objective:"Atrair o público local",metric:1,target:"50",owner:admin})),
  ]);
}
const change=(data)=>({...data,command:randomUUID()});

async function check(){
  const app=runtime();
  try{
    const db=await app.getD1Database("DB");
    await migrate(db);await seedSettings(db);
    const {get,response}=requests(app);
    const view=(user=operator,query="")=>get(setup+query,{user});
    const send=(data,{user=operator,expected=200,sameOrigin=true,path=setup}={})=>get(path,{method:"POST",data,user,expected,sameOrigin});
    const team=(person=operator)=>view(admin,"?vista=equipe&membro="+person);
    async function selectRole(role,user=operator){
      const {revision,value}=await view(user);
      await send(change({action:"preferences",revision,value:{...value,role}}),{user});
    }
    const initial=await view();
    assert.deepEqual(initial.steps.map(v=>v.done),[false,false]);
    assert(!initial.roles.includes("Comercial"));
    assert.equal((await response(setup,{user:operator})).headers.get("cache-control"),"private, no-store");
    await get(setup,{user:"",expected:401});
    await get(setup+"?vista=equipe",{user:operator,expected:403});
    const grant=change({action:"access",operation:"grant",member:operator,scope:"account",target:client});
    await send(grant,{expected:403});
    await send(grant,{user:admin,sameOrigin:false,expected:403});
    await send({...grant,member:admin,scope:"admin",target:""},{user:admin,expected:403});
    await send({...grant,target:"conta inexistente"},{user:admin,expected:409});
    await send(grant,{user:admin});await send(grant,{user:admin});
    assert.equal((await team()).audit.length,1);
    assert((await view()).roles.includes("Comercial"));
    assert((await view()).destinations.includes("performance"));
    assert.equal((await view()).roles.includes("Conteúdo"),false);
    await send(change({...grant,scope:"brand",target:"eba"}),{user:admin});
    assert((await view()).roles.includes("Conteúdo"));
    await send({...grant,target:other},{user:admin,expected:409});
    await get("/api/projetos?cliente="+encodeURIComponent(other),{user:guest});
    const preference=change({action:"preferences",revision:initial.revision,
      value:{...initial.value,role:"Operação",density:"Compacta",start:"performance",shortcuts:["projects","execution"],notices:["deadlines"],guide:"paused"}});
    await send(preference);await send(preference);
    assert.equal((await view()).value.start,"performance");
    assert.equal((await view(guest)).value.start,"hoje");
    await send({...preference,command:randomUUID()},{expected:409});
    await send({...preference,command:randomUUID(),revision:1,value:{...preference.value,role:"Gestão"}},{expected:400});

    const capture=randomUUID();
    await send({id:capture,body:"Primeira ideia P14",kind:null,url:"",company:null,tags:[],attachmentIds:[]},{path:"/api/caixa-de-entrada",expected:201});
    await send(change({action:"preferences",revision:1,value:{...preference.value,role:"Primeiros passos",guide:"active"}}));
    assert.deepEqual((await view()).steps.map(v=>v.done),[true,false]);
    assert.deepEqual((await view(guest)).steps.map(v=>v.done),[false,false]);
    const project=randomUUID();
    await send(change({action:"save",id:project,revision:0,activate:true,document:{
      title:"Primeiro projeto P14",objective:"Organizar a captura",category:"Conteúdo",company:"",owner:operator,due:"",step:0,members:[],deliveries:[],
    }}),{path:"/api/projetos"});
    assert.deepEqual((await view()).steps.map(v=>v.done),[true,true]);
    const task=randomUUID();
    await send({id:task,project,kind:"task",source:{kind:"capture",id:capture,scope:""},title:"Ação com origem",owner:operator,due:"",
      estimate:60,category:"Solicitação",description:"Revisar ideia",priority:"Média",checklist:[]},{path:"/api/projetos/acoes",expected:201});
    const linked=await get("/api/execucao?tarefa="+task,{user:operator});
    assert.equal(linked.tasks[0].project,project);

    const model=change({kind:"plan",revision:0,value:{kind:"plan",description:"Planejar o ciclo",items:["Validar requisitos"]}});
    await send(model,{path:models,expected:403});await send(model,{user:admin,path:models});await send(model,{user:admin,path:models});
    const loaded=(await get(models,{user:operator})).items.find(row=>row.kind==="plan");
    assert.equal(loaded.value.items[0],"Validar requisitos");assert.equal(loaded.revision,1);
    await send(change({...model,value:{...model.value,items:["Outra revisão"]}}),{user:admin,path:models,expected:409});
    await send(change({kind:"plan",revision:1,value:null}),{user:admin,path:models});
    assert.equal((await get(models,{user:operator})).items[0].value,null);
    assert.equal(await db.prepare("SELECT count(*) FROM workspace_model_versions").first("count(*)"),2);

    const owned=randomUUID();
    await send({action:"create",deal:owned,requestId:randomUUID(),revision:0,values:{
      company:"Clínica Horizonte",name:"Contato local",email:"contato@example.test",
    }},{path:"/api/crm",expected:201});
    assert((await team()).derived.some(row=>row.id===client&&row.source==="Oportunidade atribuída"));
    await selectRole("Comercial");
    assert.deepEqual((await view()).steps.map(step=>step.done),[true,false]);
    await send({action:"return",deal:owned,requestId:randomUUID(),revision:1,
      values:{kind:"Ligação",note:"Combinamos o próximo retorno."}},{path:"/api/crm"});
    assert.deepEqual((await view()).steps.map(step=>step.done),[true,true]);

    await selectRole("Gestão",admin);
    assert.deepEqual((await view(admin)).steps.map(step=>step.done),[false,false]);
    const {version}=await get("/api/carteira",{user:admin});
    await send({id:randomUUID(),version,change:{kind:"decision",company:client,stage:"Posicionar",title:"Revisar proposta",
      action:"Testar",reason:"Revisão mensal",evidence:"Histórico de conversas",step:"Revisar os contatos",owner:admin,due:new Date().toISOString().slice(0,10),radarId:""}},
      {user:admin,path:"/api/carteira"});
    assert.deepEqual((await view(admin)).steps.map(step=>step.done),[true,false]);
    const revoke=change({...grant,operation:"revoke"});
    await send(revoke,{user:admin});await send(revoke,{user:admin});
    const after=await team();
    assert(!after.grants.some(row=>row.target===client));assert.equal(after.audit.length,3);
    assert(after.derived.some(row=>row.id===client));
    assert.equal((await view()).value.start,"performance");
    await db.prepare("UPDATE crm_deals SET owner=? WHERE id=?").bind(admin,owned).run();
    assert.equal((await view()).value.start,"hoje");
    assert(!(await view()).roles.includes("Comercial"));
    const accessChecks=await Promise.all(["/configuracoes","/integracoes"].map(path=>app.dispatchFetch(origin+path,{headers:auth(admin)})));
    for(const page of accessChecks){assert.equal(page.status,200);await page.body?.cancel();}
    console.log("P14 · preferências por pessoa, onboarding com evidência real, captura → projeto → tarefa, auditoria e revogação, autorização por papel e modelos versionados.");
  }finally{await app.dispose();}
}
if(fileURLToPath(import.meta.url)===process.argv[1])await check();
