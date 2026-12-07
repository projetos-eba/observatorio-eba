import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function checkPersonalSpace({call,db,headers,origin,peer,admin,bucket}) {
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

  const trash="/api/lixeira";
  const personal=(kind,target)=>({kind,target,scope:""});
  const trashPreview = (item,identity=headers) => get(trash+"?"+new URLSearchParams({tipo:item.kind,marca:item.scope,id:item.target}),identity);
  const trashCommand = async (item, action, identity=headers) => {
    const {revision,entityVersion} = await confirm(await trashPreview(item,identity),200);
    return {...item,action,revision,entityVersion,command:randomUUID()};
  };
  const noteItem=personal("note",id);
  assert.equal((await trashPreview(noteItem,admin)).status,404);
  await confirm(await post(notes,{action:"share",id,readers:["cf-access:peer"]}),200);
  await confirm(await post(trash,await trashCommand(noteItem,"archive")),200);
  assert.equal((await get(path)).status,404);
  assert.equal((await get(path,peer)).status,404);
  assert.equal((await get(attachments+"?id="+image,peer)).status,404);

  assert.equal((await get(inbox+"?id="+capture).then(r=>r.json())).destinationUnavailable,true);
  assert.equal((await get(trash,admin).then(r=>r.json())).entries.some(entry=>entry.target===id),false);
  const listed=await confirm(await get(trash),200);
  assert(listed.entries.some(entry=>entry.target===id&&entry.scope===""));
  await confirm(await post(trash,await trashCommand(noteItem,"restore")),200);
  await confirm(await get(path,peer),200);
  await confirm(await post(trash,await trashCommand(noteItem,"archive")),200);

  const purgeNote=await trashCommand(noteItem,"purge");
  const concurrent = await Promise.all([post(trash,purgeNote),post(trash,purgeNote)]);
  for (const response of concurrent) assert.equal((await confirm(response,200)).files,0);
  assert.equal((await confirm(await post(trash,purgeNote),200)).files,0);
  assert(await bucket.head("meu-espaco/arquivo/"+image));
  assert.equal(await db.prepare("SELECT count(*) n FROM space_note_versions WHERE note=?").bind(id).first("n"),0);
  assert.equal((await post(notes,{...edit,revision:0})).status,409);

  const captureItem=personal("capture",capture);
  await confirm(await post(inbox,{action:"archive",id:capture,archived:true}),200);
  await confirm(await post(trash,await trashCommand(captureItem,"archive")),200);
  await confirm(await post(trash,await trashCommand(captureItem,"restore")),200);
  assert((await get(inbox+"?id="+capture).then(r=>r.json())).archivedAt);
  await confirm(await post(trash,await trashCommand(captureItem,"archive")),200);
  await db.prepare(`CREATE TRIGGER test_cleanup_interrupted BEFORE UPDATE ON workspace_purges
    WHEN NEW.finished=1 BEGIN SELECT RAISE(ABORT,'test interruption'); END`).run();
  assert.equal((await confirm(await post(trash,await trashCommand(captureItem,"purge")),202)).pending,true);
  assert((await get(trash).then(r=>r.json())).entries.some(entry=>entry.target===capture&&entry.purgePending));
  assert.equal(await bucket.head("meu-espaco/arquivo/"+image),null);
  await db.prepare("DROP TRIGGER test_cleanup_interrupted").run();
  await confirm(await post(trash,{...captureItem,action:"resume",command:randomUUID(),revision:1,entityVersion:1}),200);
  assert.equal((await get(trash).then(r=>r.json())).entries.some(entry=>entry.target===capture),false);

  const originCapture=randomUUID();
  await confirm(await post(inbox,{...input,id:originCapture,attachmentIds:[]}),201);
  const survivingNote=(await confirm(await post(inbox,{...convert,id:originCapture}),201)).target;
  const originItem=personal("capture",originCapture);
  await confirm(await post(trash,await trashCommand(originItem,"archive")),200);
  await confirm(await post(trash,await trashCommand(originItem,"purge")),200);
  assert.equal((await confirm(await get(notes+"?id="+survivingNote),200)).capture,null);

  const material={kind:"material",scope:"eba",target:randomUUID()};
  const copy=randomUUID();
  const r2Key="biblioteca/eba/"+randomUUID();
  const assetKey="hub/eba/author/"+randomUUID();
  for (const key of [r2Key,assetKey]) await bucket.put(key,"exemplo");
  const metadata={media:{key:r2Key,size:7},cover:{key:assetKey,size:7},related:[]};
  for (const key of [material.target,copy]) await db.prepare(`INSERT INTO creative_materials
    (brand,id,version,title,kind,profile,search,data,author,created) VALUES ('eba',?,1,'Estudo QA','Estudo','','',?,'qa','2026-12-07')`)
    .bind(key,JSON.stringify(metadata)).run();
  await db.prepare("UPDATE creative_materials SET data=json_set(data,'$.related',json_array(?)) WHERE id=?").bind(material.target,copy).run();
  await confirm(await post(trash,await trashCommand(material,"archive",admin),admin),200);
  assert((await confirm(await trashPreview(material,admin),200)).blocked);
  await confirm(await post(trash,await trashCommand(material,"purge",admin),admin),409);
  await db.prepare("UPDATE creative_materials SET data=json_set(data,'$.related',json_array()) WHERE id=?").bind(copy).run();
  assert.equal((await confirm(await post(trash,await trashCommand(material,"purge",admin),admin),200)).files,0);
  assert(await bucket.head(r2Key));
  const copyItem={...material,target:copy};
  const transcript="biblioteca/transcricoes/eba/"+copy+"/1-0-30.json";
  await bucket.put(transcript,"[]");
  await confirm(await post(trash,await trashCommand(copyItem,"archive",admin),admin),200);
  assert.equal((await confirm(await post(trash,await trashCommand(copyItem,"purge",admin),admin),200)).files,2);
  assert.equal(await bucket.head(transcript),null);
  assert.equal(await bucket.head(r2Key),null);
  assert(await bucket.head(assetKey));

  console.log("Meu espaço: captura, anexos privados, conversões, retentativa, revisões, vínculos, favoritos, revogação, Lixeira, remoção do R2 e retomada verificados.");
}
