import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { Miniflare } from "miniflare";

const modulesRoot=realpathSync("dist/server");
const preview=await new Miniflare({
  modulesRoot,
  modules:readdirSync(modulesRoot,{recursive:true}).filter(file=>file.endsWith(".js"))
    .sort((a,b)=>Number(b==="index.js")-Number(a==="index.js"))
    .map(file=>({type:"ESModule",path:join(modulesRoot,file)})),
  compatibilityDate:"2026-01-01",compatibilityFlags:["nodejs_compat"],
  d1Databases:{DB:"radar-p11"},r2Buckets:{BUCKET:"radar-p11"},
  assets:{directory:realpathSync("dist/client"),binding:"ASSETS",routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true}},
});

const origin="http://127.0.0.1";
async function request(path, status=200, { user="editor", method="GET", data, sameOrigin=true }={}) {
  const headers=Object.fromEntries([
    ...(user ? [["oai-authenticated-user-id",user],["oai-authenticated-user-email",user+"@example.test"]] : []),
    ...(data ? [["content-type","application/json"],["origin",sameOrigin ? origin : "https://invalid.example"]] : []),
  ]);
  const response=await preview.dispatchFetch(origin+path,{method,headers,body:data && JSON.stringify(data)});
  assert.equal(response.status,status,path+" "+await response.clone().text());
  return response.json();
}
const radar=(data,status,user)=>request("/api/radar",status,{method:"POST",data,user});
const put=(data,status,user)=>request("/api/experimentos",status,{method:"PUT",data,user});
const command=(id,revision,change)=>({id,revision,change,command:randomUUID()});

try {
  const db=await preview.getD1Database("DB");
  for (const file of readdirSync("drizzle").filter(name=>name.endsWith(".sql")).sort())
    for (const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if (sql.trim()) await db.prepare(sql).run();
  const article="noticia-"+"a".repeat(64);
  const company="cliente fixture p11";
  const project=randomUUID();
  await db.batch([
    db.prepare("INSERT INTO crm_members(id,name) VALUES ('editor','Editora EBA'),('peer','Pessoa EBA'),('denied','Sem marca')"),
    db.prepare(`INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt)
      VALUES ('editor','brand','eba','editor',CURRENT_TIMESTAMP),('peer','brand','eba','editor',CURRENT_TIMESTAMP),
      ('editor','account',?,'editor',CURRENT_TIMESTAMP)`).bind(company),
    db.prepare("INSERT INTO crm_companies(id,name) VALUES (?,?)").bind(company,"Cliente fixture P11"),
    db.prepare("INSERT INTO crm_accounts(company,since) VALUES (?,CURRENT_TIMESTAMP)").bind(company),
    db.prepare(`INSERT INTO projects(id,creator,type,owner,company,title,objective,category,due,status,revision,command,created,updated)
      VALUES(?,'editor','Cliente','editor',?,'Projeto P11','','Campanha','','Ativo',1,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`)
      .bind(project,company,randomUUID()),
    db.prepare(`INSERT INTO radar_news(id,collector,groupId,url,title,summary,source,sourceDate,firstSeen,lastSeen,relevance,reason)
      VALUES (?,'fixture',?,'https://example.test/video','Novidade coletada P11','Resumo da fonte','YouTube Blog','2026-11-30',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,2,'Mudança de produto')`)
      .bind("b".repeat(64),article.slice(8)),
  ]);
  await request("/api/radar",401,{user:""});
  await request("/api/radar",403,{user:"denied"});
  await request("/api/radar",403,{method:"POST",data:{},sameOrigin:false});
  const feed=await request("/api/radar?categoria=Conte%C3%BAdo&relevancia=alta&desde=2026-11-01");
  assert(feed.items.some(item=>item.id===article));
  assert.equal((await request("/api/radar?novidade="+article)).item.summary,"Resumo da fonte");

  const originRef={kind:"signal",id:article,version:0};
  const material=await radar({action:"material",origin:originRef});
  assert.deepEqual(await radar({action:"material",origin:originRef}),material);
  const reference=(await request("/api/experimentos?referencia="+material.id)).reference;
  const plan={title:"Tempo de edição P11",hypothesis:"",variable:"",metric:"",context:"Conteúdo",
    objective:"",methodology:"",theme:"Edição",startDate:"",endDate:"",reviewDate:"",owner:"editor",
    company:"",project:"",recordId:article,reference,status:"Planejado"};
  const id=randomUUID();
  const first=command(id,0,{action:"plan",data:plan});
  assert.deepEqual(await put(first),await put(first));
  await put(command(id,1,{action:"plan",data:{...plan,status:"Em andamento"}}),400);
  const started={...plan,hypothesis:"O novo fluxo leva menos tempo",variable:"Software de edição",
    metric:"Minutos por vídeo",startDate:"2026-11-30",endDate:"2026-12-04",reviewDate:"2026-12-07",status:"Em andamento"};
  assert.equal((await put(command(id,1,{action:"plan",data:started}))).revision,2);
  const update={action:"log",note:"Dois vídeos foram editados",url:"https://example.test/evidencia"};
  const results=await Promise.all([command(id,2,update),command(id,2,update)].map(data=>
    preview.dispatchFetch(origin+"/api/experimentos",{method:"PUT",headers:{"oai-authenticated-user-id":"editor",
      "oai-authenticated-user-email":"editor@example.test","content-type":"application/json",origin},body:JSON.stringify(data)})));
  assert.deepEqual(results.map(response=>response.status).sort(),[200,409]);
  const conclusion={action:"complete",outcome:"Inconclusivo",result:"Dois vídeos de durações diferentes",
    limitations:"",learning:"Padronizar a duração",nextStep:"Ajustar"};
  await put(command(id,3,conclusion),400);
  assert.equal((await put(command(id,3,{...conclusion,limitations:"Amostra pequena"}))).revision,4);
  const snapshot=await request("/api/experimentos?teste="+id+"&versao=4");
  assert.equal(snapshot.item.evidence.length,1);
  assert.equal(snapshot.item.outcome,"Inconclusivo");
  assert.equal((await request("/api/experimentos?teste="+id+"&versao=1")).item.status,"Planejado");
  const insight={action:"insight",id:randomUUID(),title:"Padronizar duração P11",text:"Comparar vídeos com durações próximas",
    destination:"Aprendizado",origin:{kind:"experiment",id,version:4}};
  assert.deepEqual(await radar(insight),await radar(insight));
  assert((await request("/api/radar?vista=insights")).items.some(item=>item.id===insight.id && item.sourceLink.href.includes("versao=4")));
  const related=await request("/api/radar?material="+material.id);
  assert(related.experiments.some(item=>item.href.includes(id)));
  assert(related.origin.href.includes(article));
  assert((await request("/api/radar?novidade="+article)).materials[0].href.includes(material.id));

  const privateId=randomUUID();
  const scoped={...started,company,project};
  const blocked=await put(command(randomUUID(),0,{action:"plan",data:scoped}),404,"peer");
  assert.match(blocked.error,/Cliente/);
  await put(command(privateId,0,{action:"plan",data:scoped}));
  await put(command(privateId,1,{...conclusion,limitations:"Poucos dados"}));
  const privateInsight={...insight,id:randomUUID(),origin:{kind:"experiment",id:privateId,version:2}};
  await radar(privateInsight);
  await radar({action:"material",origin:privateInsight.origin},403);
  await request("/api/experimentos?teste="+privateId,404,{user:"peer"});
  assert(!(await request("/api/experimentos",200,{user:"peer"})).tests.some(test=>test.id===privateId));
  assert(!(await request("/api/store",200,{user:"peer"})).entries.some(item=>item.id===privateId || item.id===privateInsight.id));
  assert(!(await request("/api/radar?vista=insights",200,{user:"peer"})).items.some(item=>item.id===privateInsight.id));
  assert(!(await request("/api/radar?material="+material.id,200,{user:"peer"})).experiments.some(item=>item.href.includes(privateId)));
  assert((await request("/api/experimentos")).tests.some(test=>test.example));
  const preserved = await db.prepare("SELECT data,revision FROM store_entries WHERE collection='tests' AND id=?").bind(id).first();
  await db.batch([
    db.prepare("DELETE FROM store_entries WHERE collection='tests' AND id=?").bind(id),
    db.prepare("INSERT INTO store_entries(collection,id,data,revision) VALUES('tests',?,?,?)").bind(id,preserved.data,preserved.revision),
  ]);
  assert.equal((await request("/api/experimentos?teste="+id+"&versao=4")).item.outcome,"Inconclusivo");
  console.log("P11 validado: fonte, referência, revisão, inconclusivo, reenvio, concorrência e escopo.");
} finally { await preview.dispose(); }
