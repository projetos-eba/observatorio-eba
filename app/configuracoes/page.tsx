"use client";

import { useEffect,useSyncExternalStore } from "react";
import { ArrowRight,BookOpen,Compass,Settings2,Shield,SlidersHorizontal } from "lucide-react";
import { captureSavedEvent } from "../workspace/capture";
import { AccentSurface } from "../workspace/accent-surface";
import { WorkspaceShell } from "../workspace/shell";
import { useWorkspaceQuery } from "../workspace/use-query";
import { Onboarding,Preferences } from "./preferences";
import { Team } from "./team";
import { Models } from "./templates";
import { setupApi,type SetupView } from "./model";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "./p14.css";

const tabs=[{id:"preferencias",name:"Preferências",Icon:SlidersHorizontal},{id:"equipe",name:"Equipe e acessos",Icon:Shield},
  {id:"modelos",name:"Modelos e critérios",Icon:BookOpen},{id:"guia",name:"Primeiros passos",Icon:Compass}];
function subscribe(read:()=>void){
  window.addEventListener("popstate",read);
  return ()=>window.removeEventListener("popstate",read);
}

export default function Settings(){
  const search=useSyncExternalStore(subscribe,()=>window.location.search,()=>null);
  const requested=new URLSearchParams(search||"").get("vista");
  const tab=tabs.find(item=>item.id===requested)?.id||"preferencias";
  const query=useWorkspaceQuery<SetupView>(search===null?"":setupApi+(tab==="guia"?"":"?vista=preferencias"),
    "Não foi possível carregar Configurações.");
  const {data,refresh}=query;
  useEffect(()=>{
    if(tab!=="guia")return;
    window.addEventListener(captureSavedEvent,refresh);
    return ()=>window.removeEventListener(captureSavedEvent,refresh);
  },[tab,refresh]);
  return <WorkspaceShell current="/configuracoes" title="Configurações">
    <div className="p14 p14-stack">
      <AccentSurface variant="wave" className="p14-hero">
        <div className="p14-hero-copy"><span className="p14-icon"><Settings2 size={26}/></span>
          <div><h1>Configurações</h1><p>Ajuste o HUB ao trabalho da sua equipe.</p></div></div>
        <a className="crm-secondary" href="/integracoes">Abrir Integrações <ArrowRight size={17}/></a>
      </AccentSurface>
      {data && <nav className="p14-segments" aria-label="Áreas de Configurações">
        {tabs.filter(item=>item.id!=="equipe"||data.admin).map(({id,name,Icon})=><a key={id} aria-current={tab===id?"page":undefined}
          href={"/configuracoes"+(id==="preferencias"?"":"?vista="+id)}><Icon size={17}/>{name}</a>)}
      </nav>}
      {!data && !query.error && <p role="status">Carregando configurações…</p>}
      {query.error && <p role="alert" className="crm-error">{query.error.message} {query.error.status===401 ?
        <a href="/signin-with-chatgpt?return_to=%2Fconfiguracoes">Entrar</a>:<button onClick={query.refresh}>Tentar novamente</button>}</p>}
      {data && (tab==="guia"?<Onboarding data={data} refresh={refresh} settings/>:
        tab==="modelos"?<Models admin={data.admin}/>:
        tab==="equipe"?data.admin?<Team/>:<p role="alert">Equipe e acessos requer administração.</p>:
        <Preferences data={data} refresh={query.refresh}/>)}
    </div>
  </WorkspaceShell>;
}
