import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function checkRecovery({ call, db, headers, origin, peer, admin, material }) {
  const read = async (path,identity=headers,status=200) => {
    const result=await call(path,{headers:identity});
    assert.equal(result.status,status,path+" "+await result.clone().text());
    return result.json();
  };
  const write = async (path, body,identity=headers,status=200) => {
    const result=await call(path,{method:"POST",headers:{...identity,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)});
    assert.equal(result.status,status,path+" "+await result.clone().text());
    return result.json();
  };
  const search = async (q,tipo,identity=headers) => {
    const result=await read("/api/busca?"+new URLSearchParams({modo:"global",q,tipo:tipo??""}),identity);
    return result.groups.flatMap(group=>group.items);
  };
  const notes="/api/anotacoes";
  const links="/api/atalhos";
  const trash="/api/lixeira";
  const models="/api/modelos-de-anotacao";
  const review="/api/revisao-semanal";
  const note={kind:"note",id:randomUUID(),scope:""};
  const study={kind:"material",id:material.id,scope:"eba"};
  const document={title:"Apuração Q27",summary:"Abertura útil",company:null,tags:["Açúcar"],attachmentIds:[],
    sections:[{id:randomUUID(),title:"Anotações de auditoria",blocks:[{id:randomUUID(),type:"text",text:"Resumo trimestral"}]}]};
  await write(notes,{action:"save",id:note.id,revision:0,document},headers,201);
  assert.deepEqual(await search("",undefined),[]);
  assert.equal((await search("apuracao","note"))[0]?.id,note.id);
  assert.equal((await search("acucar","note"))[0]?.id,note.id);
  assert.equal((await search(note.id))[0]?.href,"/anotacoes?id="+note.id);
  assert((await search("notas auditoria","note")).some(item=>item.id===note.id));
  assert.deepEqual(await search("apuracao","note",peer),[]);
  assert.deepEqual(await search("apuracao","note",admin),[]);
  assert.equal((await search(material.id,"material"))[0]?.id,material.id);
  assert.deepEqual(await search(material.id,"material",peer),[]);
  assert((await read("/api/busca?tipo=clientes&q=cliente")).results.every(row=>row.kind==="Cliente"&&row.href.includes("acao=decisao")));
  await write(links,{...note,action:"favorite",favorite:true},peer,404);
  await write(links,{...study,action:"open"},peer,404);
  await write(notes,{action:"share",id:note.id,readers:["cf-access:peer"]});
  assert.equal((await search("apuracao","note",peer))[0]?.id,note.id);
  await write(links,{...note,action:"favorite",favorite:true},peer);
  await write(links,{...note,action:"open"},peer);
  await write(notes,{action:"share",id:note.id,readers:[]});
  assert.deepEqual(await read(links,peer),{favorites:[],recent:[]});

  for(const item of [note,study]){
    await write(links,{...item,action:"favorite",favorite:true});
    await write(links,{...item,action:"favorite",favorite:true});
    await write(links,{...item,action:"open"});
    const first=await read(links);
    assert.equal(first.favorites.filter(row=>row.id===item.id).length,1);
    assert.equal(first.recent.filter(row=>row.id===item.id).length,1);
    const preview=trash+"?"+new URLSearchParams({id:item.id,tipo:item.kind,marca:item.scope});
    const archive=async action=>{
      const {revision,entityVersion}=await read(preview);
      await write(trash,{kind:item.kind,target:item.id,scope:item.scope,action,revision,entityVersion,command:randomUUID()});
    };
    await archive("archive");
    assert.deepEqual(await search(item.id,item.kind),[]);
    assert(!(await read(links)).recent.some(row=>row.id===item.id));
    const term=item.kind==="note" ? "apuracao" : "abertura";
    const list=await read(trash+"?"+new URLSearchParams({vista:"arquivados",q:term,tipo:item.kind,marca:item.scope}));
    assert(list.entries.some(row=>row.target===item.id));
    await archive("restore");
    assert((await search(item.id,item.kind)).some(row=>row.id===item.id && row.favorite));
    assert((await read(links)).recent.some(row=>row.id===item.id));
  }
  await write(notes,{action:"preference",id:note.id,pinned:true});
  assert.equal((await read(notes+"?id="+note.id)).favorite,true);
  await write(links,{...note,action:"favorite",favorite:false});
  assert.equal((await read(notes+"?id="+note.id)).pinned,true);
  assert.equal((await read(notes+"?id="+note.id)).favorite,false);

  const task=await db.prepare("SELECT id FROM delivery_tasks LIMIT 1").first();
  assert(task);
  assert.equal((await search(task.id,"task"))[0]?.href,"/execucao?tarefa="+task.id);
  assert.deepEqual((await read("/api/execucao?tarefa="+task.id)).tasks.map(row=>row.id),[task.id]);
  await read("/api/execucao?tarefa="+task.id,peer,404);
  const id=randomUUID();
  const structure=[{title:"Resumo",blocks:["text","checklist","image"]}];
  await write(models,{action:"create",id,name:"Modelo P04",structure});
  await write(models,{action:"create",id,name:"Modelo P04",structure});
  assert.deepEqual((await read(models)).items,[{id,name:"Modelo P04",structure}]);
  assert.deepEqual((await read(models,peer)).items,[]);
  await write(models,{action:"rename",id,name:"Acesso negado"},peer,404);
  await write(models,{action:"rename",id,name:"Modelo de estudo"});
  assert.equal((await read(models)).items[0].name,"Modelo de estudo");
  await write(models,{action:"delete",id});
  assert.deepEqual((await read(models)).items,[]);

  const week="2026-12-07";
  await write(review,{week,section:"inbox",reviewed:true});
  assert.equal((await read(review+"?semana="+week)).checked.inbox,true);
  assert.deepEqual((await read(review+"?semana="+week,peer)).checked,{});
  assert.deepEqual((await read(review+"?semana=2026-12-14")).checked,{});
  console.log("P04: busca, escopos, favoritos, recentes, Arquivados, tarefas, modelos e revisão semanal verificados.");
}
