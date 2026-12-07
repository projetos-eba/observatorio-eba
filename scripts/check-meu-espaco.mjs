import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function checkPersonalSpace({call,db,headers,origin,peer,admin}) {
  const inbox="/api/caixa-de-entrada";
  const notes="/api/anotacoes";
  const attachments="/api/meu-espaco/anexos";
  const get=(path,identity=headers)=>call(path,{headers:identity});
  const post=(path,data,identity=headers)=>call(path,{
    method:"POST",headers:{...identity,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(data),
  });
  const confirm=async(response,expected)=>{
    assert.equal(response.status,expected,await response.clone().text().catch(()=>""));
    return response.json();
  };
  const image=randomUUID();
  const file=await call(attachments+"?"+new URLSearchParams({id:image,nome:"referência.png"}),{
    method:"PUT",headers:{...headers,Origin:origin},
    body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMBAASp2ZsAAAAASUVORK5CYII=","base64"),
  });
  await confirm(file,201);
  assert.equal((await get(attachments+"?id="+image,admin)).status,404);
  const badFile=await call(attachments+"?"+new URLSearchParams({id:randomUUID(),nome:"falso.png"}),{
    method:"PUT",headers:{...headers,Origin:origin,"Content-Type":"image/png"},body:"<script>fake</script>",
  });
  assert.equal(badFile.status,415);

  const capture=randomUUID();
  const input={id:capture,body:"Clínica e pesquisa\nIdeias privadas para o estudo.",kind:null,url:"",company:null,tags:["Pesquisa"],attachmentIds:[image]};
  await confirm(await post(inbox,input),201);
  await confirm(await post(inbox,input),200);
  assert.equal((await post(inbox,{...input,body:"Outra versão"})).status,409);
  assert.equal((await get(inbox+"?q=clinica").then(r=>r.json())).total,1);
  assert.equal((await get(inbox+"?id="+capture,admin)).status,404);

  const convert={action:"convert",id:capture,kind:"nota"};
  const [first,second]=await Promise.all([post(inbox,convert),post(inbox,convert)]);
  const responses=await Promise.all([first,second].map(async r=>{
    assert([200,201].includes(r.status),await r.clone().text());
    return r.json();
  }));
  assert.equal(responses[0].target,responses[1].target);
  const id=responses[0].target;
  const path=notes+"?id="+id;
  const original=await confirm(await get(path),200);
  assert.equal(original.document.sections[0].blocks[0].text,input.body);
  assert.deepEqual(original.document.attachmentIds,[image]);
  assert.equal((await get(inbox+"?vista=organizadas").then(r=>r.json())).total,1);
  assert.equal((await get(path,admin)).status,404);
  assert.equal((await get(notes+"?q=clinica",peer).then(r=>r.json())).items.length,0);
  await confirm(await post(inbox,{action:"archive",id:capture,archived:true}),200);
  assert.equal((await get(inbox+"?vista=arquivadas").then(r=>r.json())).total,1);
  await confirm(await post(inbox,{action:"archive",id:capture,archived:false}),200);

  const edit={action:"save",id,revision:original.revision,document:{...original.document,title:"Rascunho confirmado"}};
  await confirm(await post(notes,edit),200);
  await confirm(await post(notes,edit),200);
  assert.equal((await post(notes,{...edit,document:{...edit.document,title:"Versão antiga"}})).status,409);

  const linkedId=randomUUID();
  const linked={...original.document,title:"Estratégia reservada",tags:[],attachmentIds:[]};
  await confirm(await post(notes,{action:"save",id:linkedId,revision:0,document:linked}),201);
  const block=(target)=>({id:randomUUID(),type:"link",target,label:""});
  const withLink=(target)=>({...edit,revision:original.revision+1,document:{...edit.document,sections:[
    {...edit.document.sections[0],blocks:[...edit.document.sections[0].blocks,block(target)]},
  ]}});
  assert.equal((await post(notes,withLink(randomUUID()))).status,404);
  const indexed=await confirm(await post(notes,withLink(linkedId)),200);
  assert.equal(indexed.links[linkedId],linked.title);

  await confirm(await post(notes,{action:"share",id,readers:["cf-access:peer"]}),200);
  const shared=await confirm(await get(path,peer),200);
  assert.equal(shared.canEdit,false);
  assert.equal(shared.capture,null);
  assert.deepEqual(shared.links,{});
  assert.equal(shared.document.sections[0].blocks.some(item=>item.type==="link"),false);
  assert.equal((await get(attachments+"?id="+image,peer)).status,200);
  assert.equal((await post(notes,{...edit,revision:shared.revision},peer)).status,404);
  await confirm(await post(notes,{action:"preference",id,pinned:true,favorite:true},peer),200);
  assert.equal((await get(notes+"?favoritas=1",peer).then(r=>r.json())).items.length,1);
  assert.equal((await get(notes+"?favoritas=1").then(r=>r.json())).items.length,0);
  await confirm(await post(notes,{action:"share",id,readers:[]}),200);
  assert.equal((await get(path,peer)).status,404);
  assert.equal((await get(attachments+"?id="+image,peer)).status,404);
  assert.equal((await get(notes+"?favoritas=1",peer).then(r=>r.json())).items.length,0);

  await db.batch([
    db.prepare("INSERT INTO crm_companies(id,name) VALUES ('p03-fixture','Cliente P03')"),
    db.prepare("INSERT INTO crm_accounts(company,since) VALUES ('p03-fixture','2026-01-01')"),
  ]);
  for (const command of [
    {action:"task",company:"p03-fixture",kind:"Solicitação",due:"2026-12-07",estimate:30},
    {action:"study",brand:"eba",body:"Texto de estudo"},
    {action:"editorial",brand:"eba",body:"Texto de pauta",due:"2026-12-09",channel:"Instagram",format:"Post"},
  ]) {
    const key=randomUUID();
    await confirm(await post(inbox,{...input,id:key,attachmentIds:[]}),201);
    const payload={...command,id:key,title:"P03 · "+command.action};
    const result=await confirm(await post(inbox,payload),201);
    assert.equal((await confirm(await post(inbox,payload),200)).href,result.href);
    assert.equal((await get(inbox+"?id="+key).then(r=>r.json())).destination.target,result.target);
  }

  console.log("Meu espaço: captura, anexos privados, conversões, retentativa, revisões, vínculos, favoritos e revogação verificados.");
}
