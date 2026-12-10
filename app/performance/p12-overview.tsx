"use client";

import { useId } from "react";
import Image from "next/image";
import { AlertTriangle,ArrowRight,BarChart3,ChartNoAxesCombined,Filter,Layers3,Plus,Target,TrendingUp,Wallet,Zap } from "lucide-react";
import { Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis } from "recharts";
import { AccentSurface } from "../workspace/accent-surface";
import { dateLabel } from "../crm/model";
import { dayGap } from "./model";
import { number,showNumber,type Commercial,type Evidence,type Reading } from "./p12-model";

const chartColors=["#c2fd44","#a7de36","#86b62d","#658c26","#4f6d25","#344c1e"];
const metrics=[
  {id:"contracted",label:"Valor pontual contratado",icon:Wallet,unit:"BRL"},
  {id:"entries",label:"Novas oportunidades",icon:Target,unit:""},
  {id:"winRate",label:"Conversão em venda",icon:TrendingUp,unit:"%"},
  {id:"ticket",label:"Ticket médio pontual",icon:Layers3,unit:"BRL"},
] as const;

const setupSteps = [
  { title: "Defina indicadores", description: "Escolha métricas do CRM ou da mídia.", Icon: BarChart3 },
  { title: "Estabeleça metas", description: "Defina valores e limites por cliente.", Icon: Target },
  { title: "Acompanhe resultados", description: "Identifique desvios e revise ações.", Icon: Zap },
];

export function FirstSetup({admin,hasAccounts,open,connections}:{
  admin:boolean;hasAccounts:boolean;open:()=>void;connections:string;
}) {
  return <AccentSurface className="p12-empty" tone="quiet" aria-labelledby="p12-setup-title">
    <Image className="p12-setup-art" src="/performance/indicadores-iniciais.webp" width={960} height={640}
      alt="" unoptimized priority />
    <div>
      <h2 id="p12-setup-title">Configure seus indicadores e metas</h2>
      <p>{hasAccounts ? "Acompanhe a evolução dos clientes e identifique quando um resultado precisa de atenção." :
        "Cadastre um cliente na Carteira para começar a acompanhar os resultados da conta."}</p>
    </div>
    <ul className="p12-setup-steps">
      {setupSteps.map(({title,description,Icon})=><li key={title} data-eba-surface="soft-light">
        <Icon aria-hidden="true" size={26}/><div><strong>{title}</strong><p>{description}</p></div>
      </li>)}
    </ul>
    {!hasAccounts ? <a className="crm-primary" href="/carteira?vista=contas">Abrir Carteira de clientes<ArrowRight size={17} aria-hidden="true"/></a> :
      admin ? <div className="p12-actions">
        <button className="crm-primary" type="button" onClick={open}><Plus size={20} aria-hidden="true"/>Configurar indicadores e metas</button>
        <a className="crm-secondary" href={connections}>Conectar fonte</a>
      </div> : <p>Um administrador pode configurar os indicadores da conta.</p>}
  </AccentSurface>;
}

function change(value:number|null,prior:number|null,ratio:boolean) {
  if(value===null || prior===null || !ratio && prior===0)return "Sem base comparável";
  const amount=ratio ? value-prior : 100*(value-prior)/prior;
  return (amount>0 ? "+" : "")+number(amount)+(ratio ? " p.p." : "%")+" vs. período anterior";
}

function Revenue({current,prior}:{current:Reading;prior:Reading}) {
  const id=useId();
  const points:{day:string;current:number;prior:number|null}[]=[];
  const comparable=current.crm.trend.length===prior.crm.trend.length;
  for(const [i,point] of current.crm.trend.entries()){
    const previous=points.at(-1);
    points.push({day:point.day,current:(previous?.current ?? 0)+point.value,
      prior:comparable ? (previous?.prior ?? 0)+prior.crm.trend[i].value : null});
  }
  return <AccentSurface className="p12-card p12-chart-card" tone="quiet">
    <header><h2><ChartNoAxesCombined size={21}/>Evolução do valor contratado</h2><div className="p12-legend">
      <span><i/>Período atual</span>{comparable && <span><i/>Período anterior</span>}</div></header>
    <div className="p12-graph" aria-hidden="true">{points.length>0 && <ResponsiveContainer width="100%" height={220} initialDimension={{width:560,height:220}}>
      <AreaChart data={points} margin={{left:2,right:10,top:12,bottom:0}}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#c2fd44" stopOpacity=".28"/>
          <stop offset="100%" stopColor="#c2fd44" stopOpacity="0"/></linearGradient></defs>
        <CartesianGrid vertical={false} stroke="var(--hub-line)"/>
        <XAxis dataKey="day" tickFormatter={(value:string)=>value.slice(8)+"/"+value.slice(5,7)} tick={{fontSize:11,fill:"var(--hub-muted)"}} minTickGap={35}/>
        <YAxis width={56} allowDecimals={false} tick={{fontSize:11,fill:"var(--hub-muted)"}} tickFormatter={(value:number)=>value>=1000 ? number(value/1000)+" mil" : number(value)}/>
        <Tooltip contentStyle={{background:"var(--hub-surface)",border:"1px solid var(--hub-line)",borderRadius:8}}
          labelFormatter={(value)=>dateLabel(String(value))} formatter={(value)=>showNumber(Number(value),"BRL")}/>
        <Area type="monotone" dataKey="prior" name="Anterior" stroke="#90999e" fill="none" strokeWidth={2} isAnimationActive={false}/>
        <Area type="monotone" dataKey="current" name="Atual" stroke="#c2fd44" fill={"url(#"+id+")"} strokeWidth={2.5} isAnimationActive={false}/>
      </AreaChart>
    </ResponsiveContainer>}</div>
    <p className="p12-subtle">Valor pontual acumulado a partir das vendas ganhas no CRM.</p>
    <details><summary>Consultar valores por data</summary><div className="p12-series-list">{points.map((p,i)=><div key={p.day}>
      <time>{dateLabel(p.day)}</time><span>{showNumber(p.current,"BRL")}</span>{comparable && <span>{dateLabel(prior.crm.trend[i].day)} · {showNumber(p.prior,"BRL")}</span>}</div>)}</div></details>
  </AccentSurface>;
}
function Funnel({crm}:{crm:Commercial}) {
  const total=crm.stages.reduce((a,b)=>a+b.count,0);
  let cursor=0;
  const arc:string[]=[];
  for(const [i,stage] of crm.stages.entries()){
    if(!stage.count)continue;
    const start=cursor;
    cursor+=100*stage.count/total;
    arc.push(chartColors[i]+" "+start+"% "+cursor+"%");
  }
  return <AccentSurface className="p12-card" tone="quiet">
    <h2><Filter size={21}/>Resultado por etapa do funil</h2>
    <div className="p12-funnel">
      <div className="p12-ring" style={{background:arc.length ? "conic-gradient("+arc.join(",")+")" : "var(--hub-line)"}}>
        <div><strong>{total}</strong><span>oportunidades</span></div>
      </div>
      <ul>{crm.stages.map((stage,i)=><li key={stage.label}><i style={{background:chartColors[i]}}/>{stage.label}<strong>{stage.count}</strong></li>)}</ul>
    </div>
    <p className="p12-subtle">Última etapa registrada no período para as novas oportunidades.</p>
  </AccentSurface>;
}
export function Overview({current,prior,signals,accounts,company,onSelect}:{
  current:Reading;prior:Reading;signals:{id:string;data:Evidence}[];accounts:{id:string;name:string}[];
  company:string;onSelect:(id:string)=>void;
}) {
  const alert=signals.filter(signal=>signal.data.status!=="Adequado").toSorted((a,b)=>
    Number(["Abaixo da meta","Desvio"].includes(b.data.status))-Number(["Abaixo da meta","Desvio"].includes(a.data.status)));
  const equivalent=dayGap(current.through,current.from)===dayGap(prior.through,prior.from);
  return <>
    <div className="p12-kpis">{metrics.map(({id,label,icon:Icon,unit})=><AccentSurface className="p12-kpi" data-primary={id==="contracted" || undefined} key={id} tone="quiet">
      <Icon size={23}/><h2>{label}</h2><strong>{showNumber(current.crm[id],unit)}</strong>
      <p>{equivalent ? change(current.crm[id],prior.crm[id],id==="winRate") : "Sem base comparável"}</p>
      {id==="winRate" && <small>{current.crm.denominator} desfechos elegíveis · coorte do CRM</small>}
    </AccentSurface>)}</div>
    <div className="p12-chart-grid"><Revenue current={current} prior={prior}/><Funnel crm={current.crm}/></div>
    <div className="p12-chart-grid">
      <AccentSurface className="p12-card" tone="quiet"><h2><Target size={21}/>{company ? "Indicadores da conta" : "Performance por cliente"}</h2>
        <div className="p12-account-list">{accounts.filter(row=>!company || row.id===company).map(row=>{
          const items=signals.filter(signal=>signal.data.company===row.id);
          const observed=items.filter(signal=>signal.data.status==="Adequado").length;
          return <button key={row.id} type="button" onClick={()=>onSelect(row.id)} className="p12-account-row">
            <span className="p12-avatar">{row.name.slice(0,2).toUpperCase()}</span><strong>{row.name}</strong>
            <span>{items.length ? observed+" de "+items.length+" sem desvio" : "Sem indicador avaliado"}</span><ArrowRight size={17}/>
          </button>;
        })}</div>
      </AccentSurface>
      <AccentSurface className="p12-card" tone="quiet"><h2><AlertTriangle size={21}/>Principais alertas</h2>
        {alert.length ? <ul className="p12-short-alerts">{alert.slice(0,3).map(item=><li key={item.id}><span className="p12-avatar"><AlertTriangle size={17}/></span>
          <div><strong>{item.data.label}</strong><p>{item.data.reason}</p></div><span className="p12-badge" data-state={item.data.status}>{item.data.status}</span></li>)}</ul>
          : <p className="p12-subtle">Nenhum alerta no recorte atual.</p>}
        <a className="p12-text-link" href="#investigacoes">Abrir investigações <ArrowRight size={16}/></a>
      </AccentSurface>
    </div>
  </>;
}
