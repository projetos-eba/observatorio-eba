"use client";

import { useRef,useState,type FormEvent } from "react";
import { ArrowRight,BookOpen,Check } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { ProjectDialog } from "../projetos/context-panel";
import { useWorkspaceQuery } from "../workspace/use-query";
import { writeWorkspace } from "../workspace/http";
import { modelKinds,modelsApi,modelTitle,modelSchema,type ModelKind,type ModelRecord,type ModelValue } from "./template-model";

type Stage={title:string;message:string;days:number};
const emptyStage={title:"",message:"",days:3};
const links=[
  {href:"/crm?vista=metas",title:"Metas e critérios do CRM"},
  {href:"/performance",title:"Indicadores e metas de Performance"},
  {href:"/execucao?aba=capacidade",title:"Limites de capacidade e margem"},
];
function ModelEditor({kind,record,close,refresh}:{kind:ModelKind;record?:ModelRecord;close:()=>void;refresh:()=>void}){
  const value=record?.value;
  const [stages,setStages]=useState<Stage[]>(value?.kind==="sequence"?value.stages:[emptyStage]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const intent=useRef<{body:string;command:string}|null>(null);
  const description=value && "description" in value?value.description:"";
  const items=value && "items" in value?value.items.join("\n"):"";
  function editStage(index:number,patch:Partial<Stage>){setStages(rows=>rows.map((row,i)=>i===index?{...row,...patch}:row));}
  async function save(model:ModelValue|null){
    if(busy)return;
    const body=JSON.stringify(model);
    if(intent.current?.body!==body)intent.current={body,command:crypto.randomUUID()};
    setBusy(true);setError("");
    try{
      await writeWorkspace(modelsApi,{kind,value:model,revision:record?.revision||0,command:intent.current.command},"Não foi possível salvar o modelo.");
      refresh();close();
    }catch(problem){setError((problem as Error).message);}
    finally{setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const text=(key:string)=>String(form.get(key)||"").trim();
    const fields=kind==="sequence"?{stages}:kind==="checklist"?{items:text("items").split("\n").map(item=>item.trim()).filter(Boolean)}:
      kind==="plan"?{description:text("description"),items:text("items").split("\n").map(item=>item.trim()).filter(Boolean)}:
        kind==="experiment"?{description:text("description"),metric:text("metric")}:{description:text("description")};
    const result=modelSchema.safeParse({kind,...fields});
    if(!result.success){setError("Preencha os campos e confira o comprimento dos itens.");return;}
    void save(result.data);
  }
  return <ProjectDialog title={"Modelo de "+modelTitle[kind].toLocaleLowerCase("pt-BR")} close={close} drawer busy={busy}>
    <form className="p14-form" onSubmit={submit}>
      <p>Disponível ao criar novos registros. Quem aplica o modelo pode ajustar os campos antes de salvar.</p>
      {kind==="sequence"?<>
        {stages.map((stage,index)=><fieldset key={index}><legend>Etapa {index+1}</legend>
          <label>Nome<input value={stage.title} onChange={event=>editStage(index,{title:event.target.value})} maxLength={90} required/></label>
          <label>Mensagem<textarea value={stage.message} onChange={event=>editStage(index,{message:event.target.value})} rows={3} maxLength={1500} required/></label>
          <label>Intervalo em dias<input type="number" value={stage.days} onChange={event=>editStage(index,{days:Number(event.target.value)})} min={1} max={90} required/></label>
          {stages.length>1 && <button type="button" className="crm-secondary" onClick={()=>setStages(rows=>rows.filter((_,i)=>i!==index))}>Remover etapa {index+1}</button>}
        </fieldset>)}
        {stages.length<8 && <button type="button" className="crm-secondary" onClick={()=>setStages(rows=>[...rows,emptyStage])}>Adicionar etapa</button>}
      </>:<>
        {kind!=="checklist" && <label>{kind==="experiment"?"Hipótese":kind==="plan"?"Objetivo":"Ideia principal"}
          <textarea name="description" defaultValue={description} rows={4} maxLength={6000} required/></label>}
        {kind==="experiment" && <label>Indicador<input name="metric" defaultValue={value?.kind==="experiment"?value.metric:""} maxLength={500} required/></label>}
        {(kind==="plan"||kind==="checklist") && <label>{kind==="plan"?"Próximos passos":"Itens do checklist"}<textarea name="items" defaultValue={items}
          rows={5} placeholder="Um item por linha" required/></label>}
      </>}
      {error && <p role="alert" className="crm-error">{error}</p>}
      <div className="p14-actions">
        {value && <button type="button" className="crm-secondary" disabled={busy} onClick={()=>void save(null)}>Retirar modelo da equipe</button>}
        <button className="crm-primary" disabled={busy}><Check size={17}/>Salvar modelo</button>
      </div>
    </form>
  </ProjectDialog>;
}

export function Models({admin}:{admin:boolean}){
  const [selection,setSelection]=useState<ModelKind>();
  const query=useWorkspaceQuery<{items:ModelRecord[];kinds:ModelKind[]}>(modelsApi,"Não foi possível consultar modelos.");
  return <div className="p14-stack">
    <AccentSurface tone="quiet" className="p14-panel">
      <header className="p14-panel-heading"><span className="p14-icon"><BookOpen size={21}/></span><div>
        <h2>Modelos da equipe</h2><p>Use os modelos nos próprios formulários do HUB.</p></div></header>
      {query.loading && !query.data && <p role="status">Carregando modelos…</p>}
      {query.error && <p role="alert" className="crm-error">{query.error.message} <button onClick={query.refresh}>Tentar novamente</button></p>}
      <ul className="p14-access-list">
        {modelKinds.filter(kind=>query.data?.kinds.includes(kind)).map(kind=>{
          const record=query.data?.items.find(row=>row.kind===kind);
          return <li key={kind}><div><strong>{modelTitle[kind]}</strong>
            <small>{record?.value?"Revisão "+record.revision+" · "+record.author:"Padrão do formulário"}</small></div>
            {admin && <button type="button" className="crm-secondary" onClick={()=>setSelection(kind)}>{record?.value?"Editar":"Configurar"} {modelTitle[kind].toLocaleLowerCase("pt-BR")}</button>}
          </li>;
        })}
      </ul>
    </AccentSurface>
    <AccentSurface tone="quiet" className="p14-panel">
      <h2>Metas e limites</h2><p>Abra a área que usa cada critério para revisar os valores e o período.</p>
      <ul className="p14-access-list">{links.map(link=><li key={link.href}><a className="p14-subtle-link" href={link.href}>{link.title}<ArrowRight size={16}/></a></li>)}</ul>
    </AccentSurface>
    {selection && <ModelEditor kind={selection} record={query.data?.items.find(row=>row.kind===selection)} close={()=>setSelection(undefined)} refresh={query.refresh}/>}
  </div>;
}
