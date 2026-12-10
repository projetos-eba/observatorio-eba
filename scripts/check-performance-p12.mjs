import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync,readFileSync,realpathSync,writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { PDFDocument } from "pdf-lib";

export const admin="p12-admin";
export const editor="p12-editor";
export const company="verde p12";
const hidden="acme p12";
export const origin="http://127.0.0.1";
export const api="/api/performance/p12";
export const offset=(day,delta)=>new Date(Date.parse(day)+delta*86400000).toISOString().slice(0,10);
const today=new Date().toISOString().slice(0,10);
export const range={from:offset(today,-32),through:offset(today,-3)};
export const accountPath=api+"?"+new URLSearchParams({cliente:company,de:range.from,ate:range.through});
export const auth=(user)=>user ? {"oai-authenticated-user-id":user,"oai-authenticated-user-email":user+"@example.test"} : {};

export function runtime(options={}){
  const modulesRoot=realpathSync("dist/server");
  return new Miniflare({
    modulesRoot,
    modules:readdirSync(modulesRoot,{recursive:true}).filter(file=>file.endsWith(".js"))
      .sort((a,b)=>Number(b==="index.js")-Number(a==="index.js"))
      .map(file=>({type:"ESModule",path:join(modulesRoot,file)})),
    compatibilityDate:"2026-01-01",compatibilityFlags:["nodejs_compat"],
    d1Databases:{DB:"p12"},r2Buckets:{BUCKET:"p12"},
    assets:{directory:realpathSync("dist/client"),binding:"ASSETS",routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true}},
    ...options,
  });
}
export async function migrate(db){
  for(const file of readdirSync("drizzle").filter(name=>name.endsWith(".sql")).sort())
    for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql).run();
}
export async function seed(db){
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO crm_members(id,name) VALUES (?,?),(?,?)").bind(admin,"Equipe EBA",editor,"Mariana Gomes"),
    db.prepare(`INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt)
      VALUES (?,'admin','',?,CURRENT_TIMESTAMP),(?,'account',?, ?,CURRENT_TIMESTAMP),(?,'brand','eba',?,CURRENT_TIMESTAMP)`)
      .bind(admin,admin,editor,company,admin,editor,admin),
    db.prepare("INSERT INTO crm_companies(id,name) VALUES (?,?),(?,?)").bind(company,"Verde & Co.",hidden,"Acme Estratégia"),
    db.prepare("INSERT INTO crm_accounts(company,since) VALUES (?,?),(?,?)").bind(company,range.from,hidden,range.from),
    db.prepare("INSERT INTO carteira_profiles(company,data) VALUES (?,?)").bind(company,JSON.stringify({
      company,niche:"servicos",stage:"Converter",situation:"Revisão do funil",service:"Conteúdo e Performance",cycle:"Mensal",
      objective:"Aumentar oportunidades qualificadas",metric:1,target:"50",owner:editor,
    })),
  ]);
  const sources=[
    ["google-p12",company,"google_ads","1001","Google Ads · Aquisição",""],
    ["analytics-p12",company,"ga4","properties/1002","GA4 · Site e campanhas",""],
    ["failed-p12",company,"search_console","sc-domain:example.test","Search Console · Verde","falha simulada"],
    ["hidden-p12",hidden,"ga4","properties/1003","GA4 · Acme",""],
  ];
  for(const [id,client,provider,resource,name,error] of sources){
    await db.prepare(`INSERT INTO performance_sources(id,company,provider,resource,config,credential,generation,synced,fromDay,throughDay,error)
      VALUES(?,?,?,?,?,'local-fixture','seed',CURRENT_TIMESTAMP,?,?,?)`)
      .bind(id,client,provider,resource,JSON.stringify({name,currency:"BRL"}),offset(range.from,-30),range.through,error).run();
  }
  for(let index=-30;index<30;index++){
    const day=offset(range.from,index);
    await db.batch([
      db.prepare("INSERT INTO performance_daily(source,day,campaign,data) VALUES('google-p12',?,'100',?)")
        .bind(day,JSON.stringify({name:"Aquisição · pesquisa",values:{spend:index<0 ? 82+index%7 : 95+index%8,paidImpressions:720+index*7,paidClicks:index>=23 ? 0 : 55+Math.max(0,index%8),adConversions:3}})),
      db.prepare("INSERT INTO performance_daily(source,day,campaign,data) VALUES('analytics-p12',?,'',?)")
        .bind(day,JSON.stringify({name:"Propriedade web",values:{sessions:351+index*3,...(index<26 ? {keyEvents:12} : {})}})),
    ]);
  }
  const layout=[
    [-27,"Ganha","Venda",800000],[-21,"Ganha","Venda",490000],[-12,"Ganha","Venda",600000],
    [1,"Ganha","Venda",980000],[4,"Ganha","Venda",1150000],[9,"Ganha","Venda",1210000],
    [15,"Perdida","Negociação",0],[17,"Aberta","Qualificação",null],[19,"Aberta","Proposta",null],
    [20,"Ganha","Venda",1400000],[22,"Aberta","Entrada",null],[23,"Aberta","Diagnóstico",null],
    [25,"Aberta","Negociação",null],
  ];
  for(const [index,status,stage,amount] of layout){
    const id=randomUUID(),creation=offset(range.from,index)+"T12:00:00.000Z";
    const at=offset(range.from,index+1)+"T12:00:00.000Z";
    const client=index===25 ? hidden : company;
    await db.batch([
      db.prepare(`INSERT INTO crm_deals(id,company,owner,stage,status,source,service,goal,monthly,once,next,due,reason,revision,updated)
        VALUES(?,?,?,? ,?,'Indicação','Conteúdo','','500000',?,'','','',?,?)`).bind(id,client,editor,stage,status,amount,stage==="Entrada" ? 1 : 2,at),
      db.prepare("INSERT INTO crm_activities(id,deal,revision,author,kind,note,at,enteredStage) VALUES(?,?,1,?,'Cadastro','',?,'Entrada')")
        .bind(randomUUID(),id,editor,creation),
      ...(stage==="Entrada" ? [] : [db.prepare(`INSERT INTO crm_activities(id,deal,revision,author,kind,note,at,enteredStage,commercialData)
        VALUES(?,?,2,?,?,'',?,?,?)`).bind(randomUUID(),id,editor,status==="Ganha" ? "Venda ganha" : status==="Perdida" ? "Perda" : "Atualização",
          at,stage,JSON.stringify({once:amount,monthly:500000}))]),
    ]);
  }
  // Keep the second account outside the editor's grants, including ownership inherited from CRM.
  await db.prepare("UPDATE crm_deals SET owner=? WHERE company=?").bind(admin,hidden).run();
  const experiment={id:"p12-experiment",title:"Teste de landing page",company,project:"",status:"Concluído",startDate:range.from,
    endDate:range.through,completed:range.through,result:"Amostra abaixo do mínimo",learning:"Prolongar o teste",recordId:""};
  await db.prepare("INSERT INTO store_entries(collection,id,data,revision) VALUES('tests',?,?,1)").bind(experiment.id,JSON.stringify(experiment)).run();
}
export function command(id,revision,change,account=company){return {company:account,id,revision,change,command:randomUUID()};}
export function commandIndicator(id,name,metric,source,target,options={}){
  return command(id,0,{type:"indicator",value:{name,metric,source,target,unit:metric==="winRate" ? "%" : "Cliques",
    window:"7 dias",direction:"min",tolerance:0,minimum:0,active:true,...options}});
}
export function requests(runtime){
  async function response(path,{user=admin,method="GET",data,expected=200,sameOrigin=true}={}){
    const result=await runtime.dispatchFetch(origin+path,{method,
      headers:{...auth(user),...(data ? {"content-type":"application/json",origin:sameOrigin ? origin : "https://invalid.example"} : {})},
      body:data && JSON.stringify(data)});
    if(result.status!==expected)assert.fail(path+" · "+result.status+" esperado "+expected+" · "+await result.text());
    return result;
  }
  async function get(path,options){return (await response(path,options)).json();}
  async function post(data,options){return get(api,{method:"POST",data,...options});}
  return {response,get,post};
}
export async function configure(post){
  await post(commandIndicator("ind-clicks","Cliques pagos","paidClicks","google-p12",160));
  await post(commandIndicator("ind-events","Eventos-chave no site","keyEvents","analytics-p12",150));
  await post(commandIndicator("ind-search","Cliques orgânicos","organicClicks","failed-p12",200));
  await post(commandIndicator("ind-conversion","Conversão em venda","winRate","",50,{minimum:15,window:"30 dias"}));
}

async function check(){
  const preview=runtime();
  try {
    const db=await preview.getD1Database("DB");
    await migrate(db);
    const {get,post,response}=requests(preview);
    await get(accountPath,{user:"",expected:401});
    const empty=await get(api);
    assert.deepEqual(empty.indicators,[]);
    assert.equal(empty.hasCommercialHistory,false);
    await seed(db);
    await post(commandIndicator("ind-invalid","Cliques","paidClicks","google-p12",100),{sameOrigin:false,expected:403});
    await post(commandIndicator("ind-invalid","Cliques","paidClicks","google-p12",100),{user:editor,expected:403});
    await post(commandIndicator("ind-invalid","Incompatível","sessions","google-p12",100),{expected:400});
    await configure(post);
    const data=await get(accountPath,{user:editor});
    const signal=id=>data.signals.find(row=>row.data.ruleId===id);
    assert.equal(data.hasCommercialHistory,true);
    const historical=await get(api+"?"+new URLSearchParams({
      cliente:company,de:offset(range.from,-91),ate:offset(range.from,-62),
    }),{user:editor});
    assert.equal(historical.current.crm.entries,0);
    assert.equal(historical.hasCommercialHistory,true);
    assert.equal(data.current.crm.contracted,47400);
    assert.equal(data.prior.crm.contracted,18900);
    assert.equal(data.current.crm.sales,4);
    assert.equal(data.current.crm.ticket,11850);
    assert.equal(data.current.crm.denominator,5);
    assert.equal(data.current.crm.winRate,80);
    assert.equal(signal("ind-clicks").data.value,0);
    assert.equal(signal("ind-clicks").data.coverage,7);
    assert.equal(signal("ind-clicks").data.status,"Abaixo da meta");
    assert.equal(signal("ind-events").data.status,"Dados insuficientes");
    assert.equal(signal("ind-events").data.coverage,3);
    assert.equal(signal("ind-search").data.status,"Falha de integração");
    assert.equal(signal("ind-conversion").data.status,"Dados insuficientes");
    assert.equal(signal("ind-conversion").data.sample,5);
    assert(!data.current.media.some(row=>row.source==="hidden-p12"));
    await get(api+"?cliente="+encodeURIComponent(hidden),{user:editor,expected:404});
    await db.prepare("UPDATE performance_sources SET throughDay=? WHERE id='analytics-p12'").bind(offset(range.through,-1)).run();
    assert.equal((await get(accountPath)).signals.find(row=>row.data.ruleId==="ind-events").data.status,"Desatualizado");
    const alert=signal("ind-clicks");
    const investigation={type:"investigate",range,status:"Resolvido",hypothesis:"Mudança de orçamento ou entrega",checklist:["Confirmar a cobertura"],
      notes:"Leitura diária confirmada",conclusion:"A entrega parou no período. Conferir a segmentação com a equipe.",disposition:"Evidência encontrada",
      experiment:{id:"p12-experiment",revision:1}};
    await post(command(alert.id,0,{...investigation,conclusion:""}),{user:editor,expected:400});
    const record=command(alert.id,0,investigation);
    const competing=await Promise.all([record,{...record,command:randomUUID()}].map(data=>
      preview.dispatchFetch(origin+api,{method:"POST",headers:{...auth(editor),"content-type":"application/json",origin},body:JSON.stringify(data)})));
    assert.deepEqual(competing.map(row=>row.status).sort(),[200,409]);
    const winning=competing[0].status===200 ? record : {...record,command:(await db.prepare(
      "SELECT command FROM performance_p12_versions WHERE company=? AND id=?").bind(company,alert.id).first()).command};
    assert.equal((await post(winning,{user:editor})).revision,1);
    const select=api+"?"+new URLSearchParams({cliente:company,investigacao:alert.id,revisao:"1"});
    assert.equal((await get(select,{user:editor})).versions[0].data.experiment.revision,1);
    await get(select,{user:"p12-unscoped",expected:404});
    const portfolio="/api/carteira";
    const version=(await get(portfolio,{user:editor})).version;
    const change={kind:"decision",company,title:"Revisar entrega de mídia",stage:"Converter",action:"Testar",reason:investigation.conclusion,
      evidence:"Leitura de cliques pagos na última semana",step:"Revisar segmentação",owner:editor,due:today,radarId:"",
      performance:{id:alert.id,revision:1}};
    const proposal={id:randomUUID(),version,change};
    const pico=await get(portfolio,{method:"POST",data:proposal,user:editor});
    assert.equal((await get(accountPath)).decisions[0].version,pico.version);
    await get(portfolio,{method:"POST",data:{...proposal,id:randomUUID(),version:pico.version},user:editor,expected:409});

    const minutes="/api/carteira/p10",minute=randomUUID(),action=randomUUID();
    const minuteData={title:"Revisão da investigação",day:today,owner:editor,participants:[editor],objective:"Encaminhar decisão de performance",
      evidence:investigation.conclusion,discussed:"Confirmar segmentação",nextReview:today,plan:"",status:"Concluída",
      actions:[{id:action,title:"Verificar segmentação",owner:editor,due:today,done:false,decision:proposal.id}]};
    const saveMinute=(revision,data)=>get(minutes,{method:"POST",user:editor,data:{kind:"minute",company,id:minute,revision,command:randomUUID(),data}});
    const draftMinute=await saveMinute(0,{...minuteData,status:"Rascunho",actions:[]});
    const linkedMinute=await get(minutes,{method:"POST",user:editor,data:{kind:"link",company,id:minute,revision:draftMinute.revision,
      command:randomUUID(),decision:{id:proposal.id,version:pico.version}}});
    const savedMinute=await saveMinute(linkedMinute.revision,minuteData);
    const task=await get(minutes,{method:"POST",user:editor,data:{kind:"task",company,id:minute,revision:savedMinute.revision,command:randomUUID(),
      action,owner:editor,title:"Verificar segmentação",due:today}});
    const taskView=(await get("/api/execucao?tarefa="+task.task,{user:editor})).tasks[0];
    assert.equal(taskView.decision,proposal.id);
    assert.equal(taskView.minute,minute);
    assert.equal((await get(accountPath,{user:editor})).decisions[0].decision,proposal.id);

    const report=command(data.reportId,0,{type:"reportCreate",range});
    await post(report,{user:editor});
    const history=api+"?"+new URLSearchParams({cliente:company,relatorio:report.id});
    const snapshot=(await get(history)).versions[0].data;
    assert.equal(snapshot.snapshot.investigations[0].decision.decision,proposal.id);
    assert.equal(snapshot.snapshot.current.media.find(row=>row.metric==="paidClicks").value,
      data.current.media.find(row=>row.metric==="paidClicks").value);
    const exportUrl=revision=>api+"/pdf?"+new URLSearchParams({cliente:company,id:report.id,revisao:String(revision)});
    await get(exportUrl(1),{expected:409});
    const summary="Revisão de aquisição com evidências e próximos passos.";
    await post(command(report.id,1,{type:"reportSubmit",value:{...snapshot.text,summary}}),{user:editor});
    await post(command(report.id,2,{type:"reportApprove"}),{user:editor,expected:403});
    await post(command(report.id,2,{type:"reportApprove"}));
    const approvedUrl=exportUrl(3);
    const pdf=await response(approvedUrl,{user:editor});
    assert.equal(pdf.headers.get("content-type"),"application/pdf");
    const bytes=Buffer.from(await pdf.arrayBuffer());
    assert.equal(bytes.toString("ascii",0,5),"%PDF-");
    assert((await PDFDocument.load(bytes)).getPageCount()>=1);
    await db.prepare("UPDATE performance_daily SET data=json_set(data,'$.values.paidClicks',9000) WHERE source='google-p12' AND day=?").bind(range.through).run();
    await post(command(report.id,3,{type:"reportRevise"}),{user:editor});
    assert.deepEqual(Buffer.from(await (await response(approvedUrl)).arrayBuffer()),bytes);
    assert.equal((await get(history)).versions[1].data.text.summary,summary);
    assert.notEqual((await get(history)).versions[0].data.snapshot.current.media.find(row=>row.metric==="paidClicks").value,
      data.current.media.find(row=>row.metric==="paidClicks").value);
    await get(approvedUrl,{user:"p12-unscoped",expected:404});
    const week=offset(range.through,-13);
    const oldReview={company,week,generated:range.through,opportunities:2,
      rows:[{name:"Aquisição",source:"google-p12",currency:"BRL",days:7,values:{spend:1000}}],
      pending:[{resource:"properties/1002",provider:"ga4"}],decisions:[]};
    await db.prepare("INSERT INTO performance_reviews(company,week,generated,data) VALUES(?,?,?,?)")
      .bind(company,week,range.through,JSON.stringify(oldReview)).run();
    const weekly=(await get(accountPath)).weeks.find(row=>row.week===week);
    await post(command(weekly.reportId,0,{type:"reportCreate",range,week}),{user:editor});
    const weeklyData=(await get(api+"?"+new URLSearchParams({cliente:company,relatorio:weekly.reportId}))).versions[0].data;
    assert.equal(weeklyData.snapshot.weekly.week,week);
    assert.equal(weeklyData.snapshot.current.media[0].value,1000);
    assert.equal(weeklyData.snapshot.current.media[0].coverage,null);
    assert.match(weeklyData.text.limitations,/fontes pendentes/);
    if(process.env.P12_PDF_SAMPLE)writeFileSync(process.env.P12_PDF_SAMPLE,bytes);
    console.log("P12 · cálculo, qualidade, concorrência, investigação, PICO, versões, PDF e isolamento verificados.");
  }finally{await preview.dispose();}
}
if(fileURLToPath(import.meta.url)===process.argv[1])await check();
