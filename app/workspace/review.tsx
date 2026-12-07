"use client";

import { useState } from "react";
import { ArrowRight, ListChecks } from "lucide-react";
import { useWorkspaceQuery } from "./use-query";
import { workspaceError, writeWorkspace } from "./http";
import type { Commitment } from "./overview-model";
import { reviewSections, type ReviewSection } from "./review-model";

type Review = { pending: number; overdue: number; checked: Partial<Record<ReviewSection,boolean>> };
const failure = "Não foi possível abrir a revisão semanal.";

export function WeeklyReview({ week, priorities }: { week: string; priorities?: Commitment[] }) {
  const [expanded,setExpanded] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const route="/api/revisao-semanal";
  const query=useWorkspaceQuery<Review>(expanded ? route+"?"+new URLSearchParams({semana:week}) : "",failure);
  const review=query.data;
  const groups = {
    inbox:{label:"Capturas pendentes",count:review?.pending,href:"/caixa-de-entrada"},
    overdue:{label:"Tarefas vencidas",count:review?.overdue,href:"/execucao?vista=vencidas"},
    priorities:{label:"Prioridades",count:priorities?.length,href:"#prioridades"},
  };
  async function mark(section:ReviewSection, reviewed:boolean){
    if(busy)return;
    setBusy(true);setError("");
    try{
      await writeWorkspace(route,{week,section,reviewed},"Não foi possível guardar a revisão.");
      query.refresh();
    }catch(problem){setError(workspaceError(problem,"Não foi possível guardar a revisão.").message);}
    finally{setBusy(false);}
  }
  return <details className="today-weekly-review" data-eba-surface="standard" onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary><ListChecks size={20} aria-hidden="true"/> Revisão semanal</summary>
    {expanded&&<>
      <p>Pendências atuais · semana de <time dateTime={week}>{new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeZone:"UTC"}).format(new Date(week+"T12:00:00Z"))}</time></p>
      {(error||query.error)&&<p role="alert">{error||query.error?.message} {query.error&&<button type="button" className="crm-secondary" onClick={query.refresh}>Tentar novamente</button>}</p>}
      {query.loading&&!review&&<p role="status">Carregando revisão…</p>}
      {review&&<ul>{reviewSections.map(section=>{
        const {label,count,href}=groups[section];
        return <li key={section}><label><input type="checkbox" checked={!!review.checked[section]} disabled={busy||query.loading}
          onChange={event=>void mark(section,event.target.checked)}/><span>{label} <b>{count}</b></span></label>
          <a href={href} aria-label={"Abrir "+label.toLowerCase()}>Abrir <ArrowRight size={16} aria-hidden="true"/></a></li>;
      })}</ul>}
    </>}
  </details>;
}
