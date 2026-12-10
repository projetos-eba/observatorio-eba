"use client";

import { useState } from "react";
import { Activity, ArrowRight, BrainCircuit, ChartNoAxesCombined, Clock3, Megaphone, MessageCircle, Plus, ScanSearch, Sparkles, type LucideIcon } from "lucide-react";
import { museSettings, type MuseSettings } from "../conteudo/biblioteca/knowledge-contract";
import { path as libraryPath } from "../conteudo/biblioteca/client";
import { AccentSurface } from "../workspace/accent-surface";
import { useWorkspaceQuery } from "../workspace/use-query";
import { googleConnectionsHref, type GoogleProvider, type GoogleSetup, type Source as GoogleSource } from "../performance/model";
import { guides } from "./guides";
import { fmtDate, labels, providers, type Connection, type Provider, type State } from "./model";

export const platformIcon:Record<Provider,string>={instagram:"/platforms/instagram.svg",meta_ads:"/platforms/meta.svg",whatsapp:"/platforms/whatsapp.svg"};
export const serviceStates:Record<string,string>={
  connected:"Conectada",synced:"Sincronizada",disconnected:"Desconectada",attention:"Revisar acesso",
  expired:"Credencial expirada ou inválida",limited:"Aguardando limite",error:"Atualização falhou",
  ok:"Concluída",running:"Em andamento",failed:"Falhou",interrupted:"Interrompida",cancelled:"Cancelada",
};
export function serviceState(connection?:Connection){
  if(!connection)return "Desconectada";
  if(connection.busy)return "Atualizando";
  if(connection.overdue && !connection.error)return "Coleta atrasada";
  return serviceStates[connection.status]||"Revisar acesso";
}
type Group="Publicidade"|"Análise"|"Comunicação"|"Conhecimento";
const groups:{name:Group;Icon:LucideIcon}[]=[
  {name:"Publicidade",Icon:Megaphone},{name:"Análise",Icon:ChartNoAxesCombined},
  {name:"Comunicação",Icon:MessageCircle},{name:"Conhecimento",Icon:BrainCircuit},
];
export const metaGroups:Record<Provider,Group>={instagram:"Comunicação",meta_ads:"Publicidade",whatsapp:"Comunicação"};
const googleServices:{id:GoogleProvider;name:string;group:Group;Icon:LucideIcon;description:string}[]=[
  {id:"google_ads",name:"Google Ads",group:"Publicidade",Icon:Megaphone,description:"Campanhas, investimento e conversões por cliente."},
  {id:"ga4",name:"Google Analytics 4",group:"Análise",Icon:ChartNoAxesCombined,description:"Visitas e eventos das propriedades vinculadas."},
  {id:"search_console",name:"Google Search Console",group:"Análise",Icon:ScanSearch,description:"Consultas e desempenho orgânico na busca."},
];
export function PlatformIcon({provider}:{provider:Provider}){
  // eslint-disable-next-line @next/next/no-img-element -- Existing local provider marks.
  return <img src={platformIcon[provider]} alt="" width={28} height={28}/>;
}
type Card={id:string;group:Group;name:string;description:string;extra?:string;status:string;tone:string;icon:React.ReactNode;href:string;action:string};
export function IntegrationCatalog({data,open}:{data:State|null;open:()=>void}){
  const [filter,setFilter]=useState<Group|"Todas">("Todas");
  const google=useWorkspaceQuery<{ sources:GoogleSource[];admin:boolean;google?:GoogleSetup }>("/api/performance?vista=fontes","Não foi possível consultar as fontes Google.");
  const muse=useWorkspaceQuery<MuseSettings>(data?.canManage ? museSettings : "","Não foi possível consultar a chave do Muse AI.");
  const ai=useWorkspaceQuery<{providers:{enabled:number}[]}>(data?.canManage ? libraryPath("eba",{config:"1"},"/ia") : "",
    "Não foi possível consultar as configurações da IA.");
  const configuredAI=ai.data?.providers.some(provider=>provider.enabled);
  const canManage=!!data?.canManage||!!google.data?.admin;
  const meta:Card[]=data ? providers.map(provider=>{
    const connection=data.connected.find(row=>row.provider===provider);
    const source=data.sources.find(row=>row.provider===provider && row.id===connection?.id);
    const active=connection && connection.status!=="disconnected";
    return {id:provider,name:labels[provider],group:metaGroups[provider],description:guides[provider].intro,status:serviceState(connection),
      tone:active ? connection.error||connection.overdue ? "warning" : "ok" : "neutral",icon:<PlatformIcon provider={provider}/>,
      extra:source?.name && source.name+" · "+(provider==="whatsapp" ? "Última verificação "+fmtDate(connection?.verifiedAt||"") :
        source.syncedAt ? "Última coleta "+fmtDate(source.syncedAt) : "Aguardando primeira coleta"),
      href:"/integracoes?"+new URLSearchParams({app:provider,...(data.canManage&&!active?{conectar:"1"}:{})}),
      action:data.canManage ? active ? "Gerenciar" : "Conectar" : "Ver detalhes"};
  }) : [];
  const connections:Card[]=google.data ? googleServices.map(service=>{
    const sources=google.data?.sources.filter(row=>row.provider===service.id)||[];
    const linked=sources.filter(row=>row.connected);
    const failures=linked.filter(row=>row.error).length;
    const pending=linked.filter(row=>!row.synced||row.pendingWindows).length;
    const synced=sources.map(row=>row.synced).filter(Boolean).sort().at(-1);
    const status=failures ? "Coleta com falha" : pending ? "Importando dados" : linked.length ? "Conectada" :
      sources.length ? "Histórico disponível" : "Sem conta vinculada";
    return {id:service.id,name:service.name,description:service.description,group:service.group,status,
      tone:failures?"warning":linked.length&&!pending?"ok":"neutral",icon:<service.Icon size={25}/>,
      extra:[linked.length?linked.length+(linked.length===1?" recurso ativo":" recursos ativos"):"",synced?"Última coleta "+fmtDate(synced):""].filter(Boolean).join(" · "),
      href:googleConnectionsHref("",service.id),action:google.data?.admin ? linked.length ? "Gerenciar" : "Conectar" : "Ver fontes"};
  }) : [];
  const knowledge:Card[]=data?.canManage ? [
    {id:"muse",name:"Muse AI",group:"Conhecimento",description:"Busca e importação de estudos para revisão.",
      status:muse.error ? "Status indisponível" : !muse.data ? "Consultando" : muse.data.key ? "Chave ativa" : "Sem chave ativa",tone:muse.data?.key?"ok":"neutral",
      extra:muse.data?.key ? "Emitida em "+fmtDate(muse.data.key.created) : undefined,
      icon:<BrainCircuit size={24}/>,href:"/integracoes?grupo=conhecimento#muse-ai",action:"Gerenciar chaves"},
    {id:"ai",name:"IA da Biblioteca",group:"Conhecimento",description:"Configuração de OpenAI e Claude para a Biblioteca Criativa.",
      status:ai.error ? "Status indisponível" : !ai.data ? "Consultando" : configuredAI ? "Configurada" : "Desativada",tone:"neutral",
      icon:<Sparkles size={24}/>,href:"/integracoes?grupo=conhecimento#ia-biblioteca",action:"Ver configuração"},
  ] : [];
  const cards=[...meta,...connections,...knowledge];
  const jobs=(data?.jobs||[]).slice().sort((a,b)=>b.started.localeCompare(a.started)).slice(0,4);
  return <div className="p14-stack">
    <div className="p14-catalog-bar">
      <div><Activity size={21}/><span><strong>{cards.length} {cards.length===1?"serviço disponível":"serviços disponíveis"}</strong><small>Na Central de Integrações</small></span></div>
      {canManage && <button type="button" className="crm-primary" onClick={open}><Plus size={18}/>Conectar aplicação</button>}
    </div>
    <div className="p14-catalog-grid">
      <div className="p14-stack">
        <div className="p14-segments" role="group" aria-label="Finalidade da integração">
          {(["Todas",...groups.map(group=>group.name)] as const).filter(name=>name==="Todas"||cards.some(card=>card.group===name)).map(name=>
            <button type="button" key={name} aria-pressed={filter===name} onClick={()=>setFilter(name)}>{name}</button>)}
        </div>
        {google.error && <p className="crm-error" role="alert">{google.error.message} <button onClick={google.refresh}>Tentar novamente</button></p>}
        {google.loading && !google.data && <p role="status">Consultando o catálogo…</p>}
        {groups.filter(group=>filter==="Todas"||filter===group.name).map(({name,Icon})=>{
          const items=cards.filter(card=>card.group===name);
          return items.length>0 && <section className="p14-category" key={name} aria-label={name}>
            <h2><Icon size={21}/>{name}</h2>
            <div className="p14-cards">{items.map(card=><AccentSurface tone="quiet" className="p14-integration" key={card.id}>
              <div className="p14-integration-top"><span className="p14-icon">{card.icon}</span><div>
                <h3>{card.name}</h3><p>{card.description}</p></div></div>
              <footer><div><span className="p14-badge" data-tone={card.tone}>{card.status}</span>{card.extra && <small>{card.extra}</small>}</div>
                <a className={card.action==="Conectar"?"crm-primary":"crm-secondary"} href={card.href} aria-label={card.action+" "+card.name}>{card.action}<ArrowRight size={15}/></a>
              </footer>
            </AccentSurface>)}</div>
          </section>;
        })}
      </div>
      <aside className="p14-stack p14-catalog-side">
        <AccentSurface tone="quiet" className="p14-panel">
          <h2>Conectar com o escopo certo</h2><ol className="p14-caption-steps">
            <li>Escolha o serviço e veja quais dados o HUB consulta.</li><li>Autorize com a conta responsável pelo recurso.</li>
            <li>Confira a conta vinculada e acompanhe a primeira coleta.</li></ol>
        </AccentSurface>
        <AccentSurface tone="quiet" className="p14-panel">
          <h2><Clock3 size={20}/>Consultas recentes</h2>
          {jobs.length ? <ul className="p14-access-list">{jobs.map(job=><li key={job.id}><div>
            <strong>{labels[job.provider]}</strong><small>{serviceStates[job.status]||job.status} · {fmtDate(job.started)}</small></div>
            <a className="p14-subtle-link" href={"/integracoes?app="+job.provider+"#historico-integracoes"}>Abrir</a></li>)}</ul> :
            <p>Nenhuma consulta da Meta disponível no seu acesso.</p>}
          <a className="p14-subtle-link" href={googleConnectionsHref()}>Ver fontes Google <ArrowRight size={16}/></a>
        </AccentSurface>
      </aside>
    </div>
  </div>;
}
export { googleServices };
