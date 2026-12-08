import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function checkProjects({call,db,origin,headers,peer,unscoped,admin,material}) {
  const endpoint="/api/projetos";
  const context="/api/contexto";
  const actions=endpoint+"/acoes";
  const request = async (path,{identity=headers,body,method=body ? "POST" : "GET",status=200}={}) => {
    const response=await call(path,{method,headers:{...identity,Origin:origin,"Content-Type":"application/json"},
      ...(body ? {body:JSON.stringify(body)} : {})});
    assert.equal(response.status,status,path+" "+await response.clone().text());
    return response.json();
  };
  const body=(path,value,identity=headers,status=200,method="POST")=>request(path,{identity,body:value,status,method});
  const company=(await db.prepare("SELECT company FROM crm_accounts LIMIT 1").first()).company;
  const grant=()=>db.prepare(`INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt)
    VALUES ('cf-access:peer','account',?,'cf-access:editor',CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING`).bind(company).run();
  await grant();
  const project=randomUUID(),external=randomUUID(),draft=randomUUID(),delivery=randomUUID();
  const doc={title:"Lançamento P05",objective:"Preparar uma iniciativa conectada",category:"Campanha",company:"",
    owner:"cf-access:editor",due:"2030-03-28",step:0,members:["cf-access:peer"],
    deliveries:[{id:delivery,title:"Validar a campanha",due:"2030-03-20",done:false}]};
  const save=(id,document,activate=true,revision=0)=>body(endpoint,{action:"save",id,command:randomUUID(),revision,document,activate});
  await save(project,doc);
  await save(external,{...doc,title:"Campanha de cliente",company});
  await save(draft,{...doc,title:"Rascunho P05"},false);
  const detail=(id,identity=headers,status=200)=>request(endpoint+"?id="+id,{identity,status});
  assert.equal((await detail(draft)).status,"Rascunho");
  await detail(draft,peer,404);
  await detail(project,unscoped,404);
  assert.equal((await detail(external,peer)).company,company);
  await save(draft,{...doc,title:"Rascunho retomado"},true,1);
  assert.equal((await detail(draft)).title,"Rascunho retomado");

  const note={kind:"note",id:randomUUID(),scope:""};
  const noteBody={title:"Estratégia P05",summary:"Nota privada de teste",company:null,tags:[],attachmentIds:[],
    sections:[{id:randomUUID(),title:"Objetivo",blocks:[]}]};
  await body("/api/anotacoes",{id:note.id,action:"save",revision:0,document:noteBody},headers,201);
  const getContext=(record,extra={},identity=headers,status=200)=>request(context+"?"+new URLSearchParams({...record,...extra}),{identity,status});
  const link=(id,record=note,linked=true,revision=0,identity=headers,status=200,command=randomUUID())=>
    body(context,{project:id,record,linked,revision,command},identity,status,"PUT");
  const found=await getContext(note,{q:"lancamento"});
  assert(found.candidates.some(item=>item.id===project));
  const results=await Promise.all([link(project),link(project)]);
  assert.equal(results.length,2);
  await link(external);
  await link(project,note,true,0,peer,404);
  assert.equal((await detail(project)).counts.note,1);
  assert.equal((await detail(project,peer)).counts.note,0);
  assert.equal((await detail(project,admin)).counts.note,0);
  assert.equal((await getContext(note)).relations.length,2);
  await link(project,note,false,1);
  assert.equal((await detail(project)).counts.note,0);
  assert.equal((await getContext(note)).relations.find(item=>item.item.id===project).linked,false);
  await link(project,note,true,2);
  assert.equal((await detail(project)).counts.note,1);
  await body("/api/anotacoes",{id:note.id,action:"share",readers:["cf-access:peer"]});
  assert.equal((await detail(project,peer)).counts.note,1);
  await body("/api/anotacoes",{id:note.id,action:"share",readers:[]});
  assert.equal((await detail(project,peer)).counts.note,0);
  assert(!(await detail(project,peer)).timeline.some(item=>item.item?.id===note.id));

  const capture={kind:"capture",id:randomUUID(),scope:""};
  await body("/api/caixa-de-entrada",{id:capture.id,body:"Captura para tarefa P05",kind:null,url:"",company:null,tags:[],attachmentIds:[]},headers,201);
  const intent={id:randomUUID(),project,kind:"task",source:capture,title:"Tarefa interna P05",owner:"cf-access:peer",
    due:"2030-03-20",estimate:120,category:"Campanha",description:"Execução da iniciativa",priority:"Alta",
    checklist:[{id:randomUUID(),text:"Revisar",done:false}]};
  const task=await body(actions,intent,headers,201);
  assert.equal((await body(actions,intent,headers,201)).id,task.id);
  const taskData=await request("/api/execucao?tarefa="+task.id,{identity:peer});
  assert.equal(taskData.tasks[0].priority,"Alta");
  await request("/api/execucao?tarefa="+task.id,{identity:unscoped,status:404});
  assert.equal((await request("/api/caixa-de-entrada?id="+capture.id)).destination.target,task.id);
  const taskContext=await getContext(task,{},peer);
  assert.equal(taskContext.origins.length,0);
  assert((await getContext(task)).origins.some(item=>item.id===capture.id));
  assert.equal((await detail(project)).completed,0);
  const before=(await detail(project)).revision;
  await body(endpoint,{id:project,command:randomUUID(),action:"delivery",revision:before,delivery,done:true,task:task.id},peer);
  await body(endpoint,{id:project,command:randomUUID(),action:"delivery",revision:before,delivery,done:false},peer,409);
  assert.equal((await detail(project)).completed,1);
  const study={kind:"material",id:material.id,scope:"eba"};
  await link(project,study);
  const plan=await body(actions,{id:randomUUID(),project,kind:"plan",source:note,title:"Plano P05",objective:"Organizar a estratégia",steps:["Começar"]},headers,201);
  assert.equal((await request(actions+"?"+new URLSearchParams({id:plan.id,project}))).steps[0],"Começar");
  await body(actions,{id:plan.id,project,revision:1,title:"Plano atualizado",objective:"Organizar a estratégia",steps:["Continuar"]},peer,200,"PATCH");
  const experiment=await body(actions,{id:randomUUID(),project,kind:"experiment",source:note,title:"Experimento privado P05",
    hypothesis:"Testar uma hipótese",metric:"Conversão"},headers,201);
  const piece=await body(actions,{id:randomUUID(),project,kind:"piece",source:study,title:"Pauta P05",
    brief:"Criar material para a iniciativa",due:"2030-03-20",channel:"Instagram",format:"Vídeo"},headers,201);
  assert(piece.href.includes("editorial"));
  await db.prepare(`INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt)
    VALUES ('cf-access:peer','brand','eba','cf-access:editor',CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING`).run();
  assert((await request("/api/experimentos",{identity:peer})).tests.some(item=>item.id===experiment.id));
  const stranger="cf-access:no-scope";
  await request("/api/execucao",{identity:unscoped});
  await db.prepare(`INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt)
    VALUES (?,'brand','eba','cf-access:editor',CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING`).bind(stranger).run();
  assert(!(await request("/api/experimentos",{identity:unscoped})).tests.some(item=>item.id===experiment.id));
  assert(!(await request("/api/store",{identity:unscoped})).entries.some(item=>item.id===experiment.id));
  await db.prepare("DELETE FROM workspace_permissions WHERE member='cf-access:peer' AND scope='account' AND target=?").bind(company).run();
  await detail(external,peer,404);
  const searchable=()=>request("/api/busca?"+new URLSearchParams({modo:"global",q:project,tipo:"project"}));
  await body("/api/atalhos",{kind:"project",id:project,scope:"",action:"favorite",favorite:true});
  assert((await searchable()).groups[0].items[0].favorite);
  const state=async status=>body(endpoint,{id:project,command:randomUUID(),action:"status",revision:(await detail(project)).revision,status});
  await state("Pausado");
  await state("Arquivado");
  assert.deepEqual((await searchable()).groups,[]);
  assert((await request("/api/lixeira?vista=arquivados&tipo=project")).entries.some(item=>item.target===project));
  assert(!(await request("/api/lixeira?vista=arquivados&tipo=project",{identity:unscoped})).entries.some(item=>item.target===project));
  await state("Restaurar");
  assert.equal((await detail(project)).status,"Pausado");
  assert.equal((await detail(project)).counts.note,1);
  assert((await searchable()).groups[0].items[0].favorite);
  console.log("P05: projetos, vínculos, permissões, conversões, progresso e recuperação verificados.");
}
