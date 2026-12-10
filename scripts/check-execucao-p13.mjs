import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { auth,migrate,offset,origin,runtime } from "./check-performance-p12.mjs";

export const root="/api/execucao/p13";
export const admin="gestora-p13";
export const editor="mariana-p13";
export const other="bruno-p13";
export const client="flora p13";
export const secondary="studio porto p13";
export const launch=randomUUID();
export const studio=randomUUID();
export const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo"}).format(new Date());
export const week=offset(day,-((new Date(day+"T12:00:00Z").getUTCDay()+6)%7));
export const month=day.slice(0,7);
export const context={company:client,project:launch};
export const secondaryContext={company:secondary,project:studio};
export const unknown={company:"",project:""};
export const key=(action,props={},id=randomUUID(),revision=0)=>({action,id,revision,command:randomUUID(),...props});

export function clientFor(preview) {
  async function request(path,data,{user=admin,status=200,same=true}={}) {
    const result=await preview.dispatchFetch(origin+path,{method:data?"POST":"GET",
      headers:{...auth(user),...(data?{"content-type":"application/json",origin:same?origin:"https://invalid.example"}:{})},
      body:data&&JSON.stringify(data)});
    const content=await result.json();
    assert.equal(result.status,status,JSON.stringify({path,action:data?.action,response:content}));
    return content;
  }
  function post(data,options){return request(root,data,options);}
  function read(values={},options){return request(root+"?"+new URLSearchParams(values),undefined,options);}
  return {request,post,read};
}

export async function seedExecution(db){
  await db.batch([
    db.prepare("INSERT INTO crm_members(id,name) VALUES (?,'Camila Rocha'),(?,'Mariana Gomes'),(?,'Bruno Salles'),('externo-p13','Pessoa externa')")
      .bind(admin,editor,other),
    db.prepare(`INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt)
      VALUES (?,'admin','',?,CURRENT_TIMESTAMP),(?,'account',?,?,CURRENT_TIMESTAMP),(?,'account',?,?,CURRENT_TIMESTAMP)`)
      .bind(admin,admin,editor,client,admin,other,secondary,admin),
    db.prepare("INSERT INTO crm_companies(id,name) VALUES (?,'Flora & Co.'),(?,'Studio Porto')").bind(client,secondary),
    db.prepare("INSERT INTO crm_accounts(company,since) VALUES (?,?),(?,?)").bind(client,offset(day,-45),secondary,offset(day,-45)),
  ]);
  for(const [id,company,owner,title] of [[launch,client,editor,"Lançamento Primavera"],[studio,secondary,other,"Calendário de conteúdo"]]){
    await db.prepare(`INSERT INTO projects(id,creator,type,owner,company,title,objective,category,due,status,revision,command,created,updated)
      VALUES(?,?,'Cliente',?,?,?,'Organizar as próximas entregas','Campanha',?,'Ativo',1,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`)
      .bind(id,owner,owner,company,title,offset(day,5),randomUUID()).run();
  }
}

export const task=(title,owner,ref=context,props={})=>key("task",{context:ref,title,owner,due:day,estimate:600,kind:"Campanha",checklist:[],...props});
const effort=(taskId,minutes,props={})=>key("effort",{task:taskId,activity:"Produção da campanha",day,minutes,rework:false,notes:"",voided:false,...props});
const cost=(kind,description,amount)=>({id:randomUUID(),kind,description,amount});
const budget=(ref,value)=>key("budget",{context:ref,month,value:{revenue:null,estimate:null,received:null,hourly:null,costs:[],complete:true,...value}});
const close=(revision=0)=>key("close",{month},randomUUID(),revision);

async function check(){
  const preview=runtime();
  try{
    const db=await preview.getD1Database("DB");await migrate(db);await seedExecution(db);
    const {request,post,read}=clientFor(preview);
    await read({}, {user:"",status:401});
    const privateTask=task("Organizar a próxima semana",editor,unknown,{due:"",estimate:null});
    await post(privateTask,{user:editor});await post(privateTask,{user:editor});
    await request("/api/execucao?tarefa="+privateTask.id,undefined,{user:other,status:404});
    assert((await request("/api/execucao?recorte=semPrazo",undefined,{user:editor})).tasks.some(t=>t.id===privateTask.id));
    await post(task("Projeto indisponível",editor,secondaryContext),{user:editor,status:404});
    const first=task("Revisar criativos de lançamento",editor,context,{estimate:1200,checklist:["Revisar entrega","Conferir versão"]});
    await post(first,{user:editor,status:403,same:false});
    await post(first,{user:editor});await post(first,{user:editor});
    const byProject=await request("/api/execucao?projeto="+launch,undefined,{user:editor});
    assert.equal(byProject.tasks[0].id,first.id);assert.equal(byProject.tasks[0].checklist.length,2);assert.equal(byProject.stats.today,1);
    await request("/api/execucao",{action:"update",id:first.id,revision:1,owner:editor,status:"Bloqueada",due:day,estimate:1200,actual:null,details:{description:"Aguardando criativos",
      priority:"Alta",checklist:byProject.tasks[0].checklist.map((item,i)=>({...item,done:i===0}))}},{user:editor});
    const updated=(await request("/api/execucao?tarefa="+first.id,undefined,{user:editor})).tasks[0];
    assert.equal(updated.status,"Bloqueada");assert.equal(updated.checklist[0].done,true);
    const second=task("Produzir peças do calendário",other,secondaryContext,{estimate:1800});await post(second,{user:other});
    await request("/api/execucao",{action:"capacity",week,minutes:960},{user:editor});
    await post(key("booking",{task:first.id,week,minutes:1200}),{user:editor});
    const entry=effort(first.id,1200,{rework:true});await post(entry,{user:editor});await post(entry,{user:editor});
    await post(effort(second.id,1800,{minutes:1201}),{user:other});
    await post(effort(second.id,599),{user:other});
    let capacity=await read({semana:week},{user:editor});
    assert.equal(capacity.totals.available,960);
    assert.equal(capacity.totals.committed,1200);
    assert.equal(capacity.totals.actual,1200);assert.equal(capacity.totals.rework,1200);
    const isolate=await read({semana:week},{user:"externo-p13"});
    assert.equal(isolate.efforts.length,0);
    assert.equal(isolate.taskChoices.length,0);
    await post({...entry,command:randomUUID(),revision:1,minutes:900},{user:other,status:404});

    const old=task("Registro anterior",editor,context,{estimate:null});await post(old,{user:editor});
    await request("/api/execucao",{action:"update",id:old.id,revision:1,owner:editor,status:"Concluída",due:day,estimate:null,actual:60},{user:editor});
    const bridge=effort(old.id,30);await post(bridge,{user:editor,status:400});
    await post({...bridge,legacy:"substituir"},{user:editor});
    capacity=await read({semana:week},{user:editor});assert.equal(capacity.totals.actual,1230);
    await post({...bridge,command:randomUUID(),revision:1,voided:true},{user:editor});
    capacity=await read({semana:week},{user:editor});assert.equal(capacity.totals.actual,1200);

    const series=key("series",{context,title:"Revisão recorrente",owner:editor,start:offset(day,-1),frequency:"Diária",active:true,estimate:60,checklist:["Conferir pauta"]});
    await post(series,{user:editor});
    assert.equal((await request("/api/visao-geral",undefined,{user:editor})).p13Due,true);
    await post({...series,revision:1,command:randomUUID(),active:false},{user:editor});
    assert.equal((await post({action:"sync"},{user:editor})).count,0);
    const active=key("series",{context,title:"Fechamento semanal",owner:editor,start:day,frequency:"Semanal",active:true,estimate:60,checklist:["Indicar bloqueios"]});
    await post(active,{user:editor});
    const repeated=await Promise.all([post({action:"sync"},{user:editor}),post({action:"sync"},{user:editor})]);
    assert.equal(repeated.reduce((n,row)=>n+row.count,0),1);
    assert.equal(await db.prepare("SELECT count(*) n FROM execution_occurrences WHERE series=?").bind(active.id).first("n"),1);
    const current=await request("/api/execucao?projeto="+launch,undefined,{user:editor});
    assert(current.tasks.some(t=>t.title==="Fechamento semanal" && t.checklist.length===1));
    assert.equal((await request("/api/visao-geral",undefined,{user:editor})).p13Due,false);

    await post(budget(context,{revenue:1000000,estimate:1200000,received:750000,hourly:10000,
      costs:[cost("Custo direto","Produção externa",140000),cost("Implantação","Configuração",60000),cost("Impostos","Tributo informado",50000)]}));
    await post(budget(secondaryContext,{revenue:0,hourly:0,costs:[]}));
    const pool=key("pool",{month,value:{amount:200000,method:"Horas realizadas",companies:[client,secondary]}});
    await post(pool,{user:editor,status:403});await post(pool);
    const calculation=await post(close());
    assert.equal(calculation.revision,1);
    const firstClose=(await read({mes:month,financeiro:1})).closing;
    const flora=firstClose.rows.find(row=>row.company===client);
    assert.equal(flora.actual,1200);assert.equal(flora.labor,200000);
    assert.equal(flora.contribution,550000);assert.equal(flora.allocated,80000);assert.equal(flora.operating,470000);
    assert.equal(flora.received,750000);
    assert.equal(firstClose.rows.find(row=>row.company===secondary).margin,null);
    const safe=await read({mes:month,financeiro:1},{user:editor});
    assert.deepEqual(safe.closing.rows.map(row=>row.company),[client]);assert.equal(safe.closing.pool,undefined);
    await post({...pool,revision:1,command:randomUUID(),value:{...pool.value,method:"Divisão igual"}});
    await post(close(1));
    const secondClose=(await read({mes:month,financeiro:1})).closing;
    assert.equal(secondClose.rows.reduce((sum,row)=>sum+row.allocated,0),200000);
    assert.equal(secondClose.rows.find(row=>row.company===client).operating,450000);
    assert.deepEqual((await read({mes:month,financeiro:1,revisao:1})).closing,firstClose);
    await post(close(1),{status:409});
    console.log("P13 · contexto e isolamento, pausa, concorrência, ocupação de 125%, reconciliação, rateio e histórico verificados.");
  }finally{await preview.dispose();}
}
if(fileURLToPath(import.meta.url)===process.argv[1])await check();
