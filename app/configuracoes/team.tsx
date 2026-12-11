"use client";

import { useRef,useState, type FormEvent } from "react";
import { History, ShieldCheck, UserPlus, UsersRound } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { ProjectDialog } from "../projetos/context-panel";
import { useWorkspaceQuery } from "../workspace/use-query";
import { writeWorkspace } from "../workspace/http";
import { fmtDate } from "../integracoes/model";
import { setupApi,type AccessView } from "./model";

type Grant=AccessView["grants"][number];
const names={admin:"Administrador",account:"Conta de cliente",brand:"Marca"};
const lookup=(data:AccessView,scope:Grant["scope"],target:string)=>
  scope==="admin" ? "Workspace" : (scope==="brand"?data.brands:data.accounts).find(row=>row.id===target)?.name || target;

export function Team(){
  const [member,setMember]=useState("");
  const [page,setPage]=useState(1);
  const [scope,setScope]=useState<Grant["scope"]>("account");
  const [selection,setSelection]=useState<{scope:Grant["scope"];target:string;operation:"grant"|"revoke"}>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const request=useRef("");
  const query=useWorkspaceQuery<AccessView>(setupApi+"?"+new URLSearchParams({vista:"equipe",membro:member,pagina:String(page)}),
    "Não foi possível carregar a equipe.");
  const data=query.data;
  const memberName=data?.members.find(row=>row.id===data.member)?.name;
  function open(value:NonNullable<typeof selection>){
    setError("");
    setNotice("");
    request.current=crypto.randomUUID();
    setSelection(value);
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!data)return;
    const target=String(new FormData(event.currentTarget).get("target")||"");
    open({operation:"grant",scope,target});
  }
  async function save(){
    if(!data||!selection||busy)return;
    setBusy(true);setError("");
    try{
      await writeWorkspace(setupApi,{action:"access",member:data.member,command:request.current,...selection},"Não foi possível alterar o acesso.");
      setNotice(selection.operation==="grant"?"Acesso concedido.":"Permissão explícita removida.");
      setSelection(undefined);query.refresh();
    }catch(problem){setError((problem as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="p14-stack">
    <AccentSurface tone="quiet" className="p14-panel">
      <header className="p14-panel-heading"><span className="p14-icon"><UsersRound size={22}/></span><div>
        <h2>Equipe e acessos</h2><p>Os membros aparecem após entrar pelo Cloudflare Access.</p></div></header>
      {query.loading && !data && <p role="status">Carregando equipe…</p>}
      {query.error && <p className="crm-error" role="alert">{query.error.message} <button onClick={query.refresh}>Tentar novamente</button></p>}
      {notice && <p role="status">{notice}</p>}
      {query.previous && <label className="p14-role">Pessoa<select value={member||query.previous.current} onChange={event=>{
        setMember(event.target.value);setPage(1);setNotice("");
      }}>{query.previous.members.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
      {data && <>
        <h3>Permissões explícitas</h3>
        {data.grants.length ? <ul className="p14-access-list">{data.grants.map(row=><li key={row.scope+row.target}>
          <div><strong>{names[row.scope]} · {lookup(data,row.scope,row.target)}</strong><small>Concedida por {row.author} em {fmtDate(row.at)}</small></div>
          {!(row.scope==="admin" && data.member===data.current) && <button className="crm-secondary" type="button" onClick={()=>open({scope:row.scope,target:row.target,operation:"revoke"})}>Revogar</button>}
        </li>)}</ul> : <p>Nenhuma permissão explícita para esta pessoa.</p>}
        <h3>Acessos por atribuição</h3>
        {data.derived.length ? <ul className="p14-access-list">{data.derived.map(row=><li key={row.scope+row.id+row.source}><div><strong>{row.label}</strong><small>{row.source}</small></div></li>)}</ul> :
          <p>Nenhum acesso por atribuição.</p>}
        <p>Para retirar acesso por atribuição, revise o responsável na oportunidade, na passagem comercial ou no projeto.</p>
      </>}
    </AccentSurface>
    {data && <AccentSurface tone="quiet" className="p14-panel">
      <header className="p14-panel-heading"><span className="p14-icon"><ShieldCheck size={21}/></span><div>
        <h2>Conceder acesso</h2><p>Escolha a menor permissão necessária para {memberName}.</p></div></header>
      <form className="p14-form" onSubmit={submit}>
        <div className="p14-fields">
          <label>Tipo de acesso<select value={scope} onChange={event=>setScope(event.target.value as Grant["scope"])}>
            {Object.entries(names).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
          {scope!=="admin" && <label>Destino<select key={scope} name="target" required defaultValue="">
            <option value="">Selecione</option>{(scope==="account"?data.accounts:data.brands).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
          </select></label>}
        </div>
        <div className="p14-actions"><button className="crm-primary" disabled={scope==="admin" && data.member===data.current}><UserPlus size={17}/>Revisar concessão</button></div>
      </form>
    </AccentSurface>}
    {data && <AccentSurface tone="quiet" className="p14-panel">
      <header className="p14-panel-heading"><span className="p14-icon"><History size={21}/></span><div>
        <h2>Histórico de acessos</h2><p>Alterações registradas para {memberName}.</p></div></header>
      {data.audit.length ? <ul className="p14-access-list">{data.audit.map(row=><li key={row.command}><div>
        <strong>{row.action==="grant"?"Concessão":"Revogação"} · {names[row.scope as Grant["scope"]]}{row.target && " · "+row.target}</strong>
        <small>{row.author} · {fmtDate(row.at)}</small></div></li>)}</ul> : <p>Nenhuma alteração registrada nesta página.</p>}
      {(page>1 || data.next) && <div className="p14-actions">
        <button type="button" className="crm-secondary" disabled={page<=1} onClick={()=>setPage(page-1)}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" className="crm-secondary" disabled={!data.next} onClick={()=>setPage(page+1)}>Próxima</button>
      </div>}
    </AccentSurface>}
    {data && selection && <ProjectDialog title={selection.operation==="grant"?"Revisar concessão":"Revogar acesso"} close={()=>setSelection(undefined)} busy={busy}>
      <div className="p14-form">
        <p><strong>{memberName}</strong> · {names[selection.scope]} · {lookup(data,selection.scope,selection.target)}</p>
        <p>{selection.operation==="revoke"?"Permissões de outros grupos e acessos por atribuição continuam valendo." :
          selection.scope==="admin"?"Esta pessoa poderá administrar o workspace inteiro e as credenciais de integrações." :
          "A concessão entra em vigor na próxima consulta ao HUB."}</p>
        {error && <p role="alert" className="crm-error">{error}</p>}
        <div className="p14-actions"><button type="button" className="crm-secondary" disabled={busy} onClick={()=>setSelection(undefined)}>Cancelar</button>
          <button type="button" className="crm-primary" disabled={busy} onClick={()=>void save()}>Confirmar {selection.operation==="grant"?"concessão":"revogação"}</button></div>
      </div>
    </ProjectDialog>}
  </div>;
}
