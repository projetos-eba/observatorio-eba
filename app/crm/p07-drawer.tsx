"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ArrowRight, CalendarDays, Check, CircleMinus, ClipboardList, Copy, History, Link2, Mail, MessageCircle, Phone, RefreshCw, ShieldCheck, X } from "lucide-react";
import { FormHeading, SelectionCards, useWorkspaceDialog } from "../workspace/form-patterns";
import { dateLabel, today } from "./model";
import { channels, messageFor, outcomes, priorities, reasons, statuses, type ReactivationCommand, type ReactivationDetail, type ReactivationProfile } from "./p07-model";
import { p07Save } from "./p07-form";
import type { ReactivationSeed } from "./p06-wizard";

export function ReactivationDrawer({ data, mode, close, refresh, open, create }: {
  data: ReactivationDetail; mode: "profile"|"contact"; close: () => void; refresh: () => Promise<void>;
  open: (deal: string) => void; create: (seed: ReactivationSeed) => void;
}) {
  const title = useId();
  const panel = useWorkspaceDialog("h2");
  const { row,run,contacts }=data;
  const [profile,setProfile]=useState<ReactivationProfile>(() => ({
    company:row.id,previousDeal:row.previousDeal,contact:contacts.length===1?contacts[0].id:"",ended:"",reason:reasons[0],
    priority:"Média",channels:[],permission:"unknown",evidence:"",revision:0,...data.profile,
  }));
  const contactName=contacts.find(c=>c.id===run?.contact)?.name??"";
  const stage=run?.program.steps[run.step];
  const [channel,setChannel]=useState<(typeof channels)[number]>(stage?.channel??"E-mail");
  const [message,setMessage]=useState(()=>stage?messageFor(stage.message,contactName,row.name,row.service):"");
  const [happened,setHappened]=useState(today);
  const [note,setNote]=useState("");
  const [outcome,setOutcome]=useState<(typeof outcomes)[number]>("Sem resposta");
  const [next,setNext]=useState("");
  const [due,setDue]=useState("");
  const [project,setProject]=useState("");
  const [deal,setDeal]=useState("");
  const [resume,setResume]=useState(run?.due && run.due>=today()?run.due:today());
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [issue,setIssue]=useState("");
  const [confirm,setConfirm]=useState<"cancel"|"complete">();
  const last=useRef<{body:string; request:string}>(undefined);
  type Action<T> = T extends { request:string } ? Omit<T,"request"> : never;
  async function save(command: Action<ReactivationCommand>, done: "close"|"update"|"open" = "update") {
    if (busy) return;
    const body=JSON.stringify(command);
    if(last.current?.body!==body) last.current={body,request:crypto.randomUUID()};
    setBusy(true); setIssue(""); setNotice("");
    try {
      const result=await p07Save<{deal?:string}>({ ...command,request:last.current.request } as ReactivationCommand);
      if(done==="open" && result.deal) { open(result.deal); return; }
      if(done==="close") close();
      await refresh();
      setNotice("Alteração registrada.");
    } catch (problem) { setIssue(problem instanceof Error?problem.message:"Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  const dataForRun=run?{run:run.id,revision:run.revision}:null;
  const canRecord=mode==="contact"&&run&&data.canManage&&(run.status==="active"||run.status==="paused");
  const editable=mode==="profile"&&data.canManage;
  const manual = !data.events.some(e=>e.kind==="Retorno combinado concluído") && data.events.find(e=>e.due && (e.outcome==="Resposta recebida" || e.outcome==="Interesse recuperado"));
  const follow=outcome==="Resposta recebida"||outcome==="Interesse recuperado";
  const contactForProfile=contacts.find(c=>c.id===profile.contact);
  const contactFieldOk=(item: (typeof channels)[number]) => item==="E-mail"?contactForProfile?.email:item==="Reunião"?contactForProfile?.email||contactForProfile?.phone:contactForProfile?.phone;
  const profileAction=() => void save({action:"profile",revision:profile.revision,profile:{...profile,previousDeal:row.previousDeal}},"close");
  const historicalLink=<a className="operation-action" href={"/crm?ficha="+encodeURIComponent(row.previousDeal)}><History size={16} /> Ver oportunidade anterior</a>;
  let body: ReactNode;
  if(mode==="profile"){
    body=<>
      <section className="p06-panel p07-fields" data-eba-surface="soft-light">
        <h3><ShieldCheck /> Histórico e elegibilidade</h3>
        <div className="p07-person"><span>{row.name.slice(0,2).toUpperCase()}</span><div><b>{row.name}</b><small>{row.service}</small></div></div>
        <p>Última interação {row.lastContact?dateLabel(row.lastContact):"sem registro"}</p>{historicalLink}
        {data.profile && data.profile.previousDeal!==row.previousDeal && <p>Há uma venda mais recente. Confirme o encerramento da relação atual.</p>}
        <div className="p07-two">
          <label>Encerramento do atendimento<input type="date" required value={profile.ended} max={today()} onChange={(e)=>setProfile({...profile,ended:e.target.value})} /></label>
          <label>Motivo da inatividade<select value={profile.reason} onChange={(e)=>setProfile({...profile,reason:e.target.value as typeof profile.reason})}>{reasons.map(item=><option key={item}>{item}</option>)}</select></label>
          <label>Prioridade<select value={profile.priority} onChange={(e)=>setProfile({...profile,priority:e.target.value as typeof profile.priority})}>{priorities.map(item=><option key={item}>{item}</option>)}</select></label>
          <label>Contato<select required value={profile.contact} onChange={(e)=>setProfile({...profile,contact:e.target.value,channels:[]})}><option value="">Selecionar</option>{contacts.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        </div>
      </section>
      <section className="p06-panel p07-fields" data-eba-surface="soft-light">
        <h3><Check /> Autorização de contato</h3>
        <label>Situação<select value={profile.permission} onChange={(e)=>setProfile({...profile,permission:e.target.value as typeof profile.permission})}>
          <option value="unknown">Sem comprovação</option><option value="authorized">Autorização confirmada</option><option value="declined">Desinteresse ou autorização revogada</option>
        </select></label>
        {profile.permission==="authorized" && <fieldset className="p07-channels"><legend>Canais autorizados</legend>{channels.map(item=><label className="p06-checkbox" key={item}>
          <input type="checkbox" disabled={!contactFieldOk(item)} checked={profile.channels.includes(item)}
            onChange={(e)=>setProfile({...profile,channels:e.target.checked?[...profile.channels,item]:profile.channels.filter(c=>c!==item)})} />{item}</label>)}</fieldset>}
        <label>{profile.permission==="authorized"?"Evidência da autorização":"Observação da revisão"}<textarea required maxLength={600} rows={3}
          placeholder={profile.permission==="authorized"?"Ex. autorização registrada em 12/11, conforme e-mail arquivado.":"Informe a evidência ou o motivo para manter a conta fora da fila."}
          value={profile.evidence} onChange={(e)=>setProfile({...profile,evidence:e.target.value})} /></label>
        {profile.permission!=="authorized"&&<p>Os retornos pendentes serão cancelados ao salvar.</p>}
      </section>
    </>;
  } else {
    body=<>
      <section className="p06-panel p07-fields" data-eba-surface="soft-light">
        <div className="p07-panel-heading"><div className="p07-person"><span>{row.name.slice(0,2).toUpperCase()}</span><div><b>{row.name}</b><small>{run?.program.title??row.service}</small></div></div>
          {run&&<span className="p06-tag">{statuses[run.status]}</span>}</div>
        {stage&&<p>{stage.label}{run?.due?" · "+dateLabel(run.due):""}{run?.ownerName?" · "+run.ownerName:""}</p>}
        {canRecord&&run.status==="active"&&<details className="p06-disclosure">
          <summary>Preparar mensagem <Mail size={17} /></summary>
          <label>Texto para revisar<textarea rows={4} value={message} onChange={(e)=>setMessage(e.target.value)} /></label>
          <button className="crm-secondary" type="button" disabled={!message.trim()} onClick={()=>{
            navigator.clipboard.writeText(message).then(()=>setNotice("Mensagem copiada."),()=>setNotice("Selecione o texto para copiar."));
          }}><Copy size={16} /> Copiar mensagem</button>
        </details>}
      </section>
      {canRecord && <>
        <section className="p06-panel p07-fields" data-eba-surface="soft-light">
          <SelectionCards compact legend="Canal da interação" value={channel}
            items={channels.map((label,i)=>({value:label,label,icon:[Mail,MessageCircle,Phone,CalendarDays][i]}))} onChange={(value)=>setChannel(value as typeof channel)} />
          <label>Data da interação<input type="date" required max={today()} value={happened} onChange={(e)=>setHappened(e.target.value)} /></label>
          <label>Resumo da conversa<textarea required rows={4} maxLength={1500} placeholder="Registre o que aconteceu ou o que foi combinado." value={note} onChange={(e)=>setNote(e.target.value)} /></label>
          <SelectionCards compact legend="Resultado" value={outcome}
            items={outcomes.filter((item)=>run.status==="active" || item!=="Sem resposta").map((label)=>({value:label,label,
              icon:label==="Sem resposta"?CircleMinus:label==="Desinteresse"?X:label==="Interesse recuperado"?Check:MessageCircle}))}
            onChange={(value)=>setOutcome(value as typeof outcome)} />
          {run.status==="paused"&&outcome==="Sem resposta"&&<p>Escolha a resposta recebida enquanto a sequência estava pausada.</p>}
          {follow&&<><p>Registrar a resposta encerra os retornos restantes da sequência.</p>
            <div className="p07-two"><label>Próxima ação (opcional)<input maxLength={500} value={next} onChange={(e)=>setNext(e.target.value)} /></label>
              <label>Data combinada<input type="date" min={today()} value={due} onChange={(e)=>setDue(e.target.value)} /></label></div></>}
          {outcome==="Desinteresse"&&<p>A conta sairá da fila de reativação e os retornos pendentes serão cancelados.</p>}
          {data.projects.length>0&&<label>Projeto relacionado (opcional)<select value={project} onChange={(e)=>setProject(e.target.value)}><option value="">Sem vínculo</option>
            {data.projects.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}
        </section>
        <section className="p06-panel p07-fields" data-eba-surface="soft-light">
          <h3><RefreshCw /> Gerenciar sequência</h3>
          {run.status==="paused"&&<label>Data para retomar<input type="date" min={today()} value={resume} onChange={(e)=>setResume(e.target.value)} /></label>}
          <div className="p07-actions">
            {run.status==="paused"?<button type="button" className="crm-secondary" onClick={()=>void save({action:"resume",...dataForRun!,due:resume})}>Retomar</button>
              :<button type="button" className="crm-secondary" onClick={()=>void save({action:"pause",...dataForRun!})}>Pausar</button>}
            <button type="button" className="crm-secondary" onClick={()=>setConfirm("complete")}>Concluir</button>
            <button type="button" className="crm-secondary" onClick={()=>setConfirm("cancel")}>Cancelar sequência</button>
          </div>
          {confirm&&<div className="p06-confirm"><p>{confirm==="complete"?"Concluir":"Cancelar"} esta sequência encerra as abordagens pendentes.</p>
            <div className="p07-actions"><button className="crm-secondary" type="button" onClick={()=>setConfirm(undefined)}>Voltar</button>
              <button className="crm-primary" type="button" onClick={()=>{setConfirm(undefined);void save({action:confirm,...dataForRun!});}}>Confirmar</button></div></div>}
        </section>
      </>}
      {run?.status==="interested"&&<section className="p06-panel p07-fields" data-eba-surface="soft-light">
        <h3><Link2 /> Continuidade no CRM</h3>
        {run.deal ? <button type="button" className="crm-primary" onClick={()=>open(run.deal!)}>Abrir oportunidade <ArrowRight size={17} /></button> :
          data.canManage&&<>
            {data.opportunities.length>0&&<><label>Oportunidade existente<select value={deal} onChange={(e)=>setDeal(e.target.value)}>
              <option value="">Selecionar oportunidade</option>{data.opportunities.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
              <button type="button" className="crm-secondary" disabled={!deal} onClick={()=>void save({action:"link",...dataForRun!,deal},"open")}>Vincular oportunidade</button></>}
            <button type="button" className="crm-primary" onClick={()=>create({run:run.id,company:row.name,contact:run.contact,service:row.service,
              next:data.events.find((event)=>event.outcome==="Interesse recuperado")?.next,
              due:data.events.find((event)=>event.outcome==="Interesse recuperado")?.due})}>Criar oportunidade <ArrowRight size={17} /></button>
          </>}
      </section>}
      {manual&&dataForRun&&<section className="p06-panel p07-fields" data-eba-surface="soft-light">
        <h3><CalendarDays /> Retorno combinado</h3><p>{manual.next} · {dateLabel(manual.due??"")}</p>
        {data.canManage&&<button className="crm-secondary" type="button" onClick={()=>void save({action:"acknowledge",...dataForRun})}><Check size={17}/> Marcar retorno como concluído</button>}
      </section>}
      <section className="p06-panel p07-fields" data-eba-surface="soft-light"><h3><History /> Histórico</h3>{historicalLink}
        {data.events.length?<ol className="p07-history">{data.events.map(event=><li key={event.id}>
          <strong>{event.kind}{event.outcome?" · "+event.outcome:""}</strong>
          <small>{event.author} · {dateLabel(event.happened??event.at)}{event.channel?" · "+event.channel:""}</small>
          {event.note&&<p>{event.note}</p>}{event.next&&<p>Próxima ação: {event.next} · {dateLabel(event.due??"")}</p>}
          {event.project&&<a className="operation-action" href={"/projetos?id="+encodeURIComponent(event.project)}>Abrir projeto relacionado</a>}
        </li>)}</ol>:<p>Nenhuma interação registrada nesta sequência.</p>}
      </section>
    </>;
  }
  return <dialog className="crm-modal p07-drawer" ref={panel} aria-labelledby={title} onCancel={(e)=>{ e.preventDefault(); if(confirm)setConfirm(undefined);else if(!busy)close(); }}>
    <FormHeading id={title} icon={mode==="profile"?ShieldCheck:Phone} title={mode==="profile"?"Revisar elegibilidade":"Registrar interação comercial"}
      description={mode==="profile"?"Confirme o encerramento e a autorização de contato.":"Registre o resultado e acompanhe os próximos passos."} close={close} busy={busy} />
    <form onSubmit={(e)=>{e.preventDefault();if(editable)profileAction();else if(canRecord && dataForRun)
      void save({action:"contact",...dataForRun,step:run.step,channel,happened,note,outcome,next:follow?next:"",due:follow?due:"",project});}}>
      <fieldset className="p07-drawer-body p06-step" disabled={busy||(mode==="profile"&&!editable)}>{body}</fieldset>
      {issue&&<p role="alert" className="crm-error p07-alert">{issue}</p>}
      {notice&&<p role="status" className="p07-alert">{notice}</p>}
      <footer className="p07-footer">
        <button className="crm-secondary" type="button" disabled={busy} onClick={close}>Fechar</button>
        {editable&&<button className="crm-primary" disabled={busy || !profile.evidence.trim()}><Check size={17} /> Salvar revisão</button>}
        {canRecord&&<button className="crm-primary" disabled={busy || !note.trim() || (run.status==="paused"&&outcome==="Sem resposta")}><ClipboardList size={17} /> Registrar interação</button>}
      </footer>
    </form>
  </dialog>;
}
