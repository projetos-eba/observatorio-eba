"use client";

import { useEffect,useState,type FormEvent } from "react";
import { ArrowRight, ArrowUpRight, Check, Link2 } from "lucide-react";
import { ProjectDialog } from "../projetos/context-panel";
import { googleConnectionsHref,type GoogleProvider } from "../performance/model";
import { guides } from "./guides";
import { labels,providers,type Provider,type Resource } from "./model";
import { googleServices,PlatformIcon } from "./catalog-p14";

export const connectSteps=["Escolher","Autorizar","Configurar","Validar"];
type Service=Provider|GoogleProvider;
const fields:Record<Provider,string[]>={
  instagram:["Perfil profissional","Publicações e métricas de conteúdo"],
  meta_ads:["Conta de anúncios","Investimento, impressões e cliques"],
  whatsapp:["Identificação da conta","Números comerciais vinculados"],
};

export function ConnectProgress({step}:{step:number}){
  return <ol className="p14-connect-progress" aria-label="Progresso de conexão">
    {connectSteps.map((name,index)=><li key={name} aria-current={index===step?"step":undefined} data-done={index<step || undefined}>
      <span>{index<step?<Check size={14}/>:index+1}</span>{name}</li>)}
  </ol>;
}

export function ConnectionWizard({initial,close,saved,request}:{initial:Provider|"";close:()=>void;
  saved:(provider:Provider)=>void;request:(data:Record<string,unknown>)=>Promise<{items?:Resource[]}>}){
  const [app,setApp]=useState<Service| "">(initial);
  const [step,setStep]=useState(initial?1:0);
  const [token,setToken]=useState("");
  const [secret,setSecret]=useState("");
  const [account,setAccount]=useState("");
  const [items,setItems]=useState<Resource[]>([]);
  const [choice,setChoice]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const meta=providers.find(provider=>provider===app);
  const google=googleServices.find(service=>service.id===app);
  const selected=items.find(item=>item.id===choice);
  function go(next:number){setError("");setStep(next);}
  function choose(next:Service){setApp(next);setToken("");setSecret("");setAccount("");setChoice("");setItems([]);}
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||!app)return;
    if(google){window.location.assign(googleConnectionsHref("",google.id));return;}
    if(!meta)return;
    if(step===0||step===2){go(step+1);return;}
    setBusy(true);setError("");
    const args={provider:meta,token,secret,parent:account.trim().replace(/^act_/,"")};
    try{
      if(step===1){
        const found=(await request({action:"test",...args})).items||[];
        if(!found.length)throw new Error("Nenhum recurso disponível com este acesso.");
        setItems(found);setChoice(found.some(item=>item.id===choice)?choice:found[0].id);go(2);
      }else{
        await request({action:"connect",id:choice,...args});
        setToken("");setSecret("");go(4);saved(meta);
      }
    }catch(problem){setError((problem as Error).message);}
    finally{setBusy(false);}
  }
  useEffect(()=>{
    const active=document.querySelector<HTMLElement>("[data-p14-connect-step]");
    active?.focus();
  },[step]);
  return <ProjectDialog title="Conectar integração" close={close} busy={busy}>
    <div className="p14-connect-shell">
      <ConnectProgress step={step}/>
      {step===4 ? <div className="p14-connection-success">
        <span className="p14-icon"><Check size={30}/></span><h3 data-p14-connect-step tabIndex={-1}>Acesso verificado</h3>
        <p>{meta==="whatsapp"?"O número foi validado e pode ser usado nas publicações." :
          "A conta foi vinculada. A primeira coleta aparece no histórico quando os dados estiverem disponíveis."}</p>
        <a className="crm-primary" href={"/integracoes?app="+meta}>Ver integração <ArrowRight size={16}/></a>
      </div> : <form className="p14-form" onSubmit={submit}>
        <div className="p14-connect-body">
          <div className="p14-stack">
            <h3 data-p14-connect-step tabIndex={-1}>{connectSteps[step]}{step===0?" integração":""}</h3>
            {step===0 && <fieldset className="p14-service-select"><legend>Qual serviço você quer usar?</legend>
              {providers.map(provider=><label className="p14-service-choice" key={provider}>
                <input type="radio" name="app" checked={app===provider} onChange={()=>choose(provider)}/>
                <span className="p14-icon"><PlatformIcon provider={provider}/></span><span><strong>{labels[provider]}</strong><small>{guides[provider].intro}</small></span>
              </label>)}
              {googleServices.map(service=><label className="p14-service-choice" key={service.id}>
                <input type="radio" name="app" checked={app===service.id} onChange={()=>choose(service.id)}/>
                <span className="p14-icon"><service.Icon size={20}/></span><span><strong>{service.name}</strong><small>{service.description}</small></span>
              </label>)}
            </fieldset>}
            {meta && step===1 && <>
              <p>Cole a credencial de {labels[meta]} para testar o acesso.</p>
              {meta!=="instagram" && <label>{meta==="whatsapp"?"ID da conta WhatsApp Business":"ID da conta de anúncios (opcional)"}
                <input value={account} onChange={event=>setAccount(event.target.value)} inputMode="numeric" required={meta==="whatsapp"}/></label>}
              <label>Token de acesso<input type="password" value={token} onChange={event=>setToken(event.target.value)}
                autoComplete="off" spellCheck={false} required/></label>
              {meta!=="instagram" && <details><summary>Opção avançada da Meta</summary>
                <label>App Secret, se exigido<input type="password" value={secret} autoComplete="off" onChange={event=>setSecret(event.target.value)}/></label></details>}
              <details><summary>Onde obter a credencial</summary><ol>{guides[meta].steps.map(item=><li key={item}>{item}</li>)}</ol>
                <a className="p14-subtle-link" href={guides[meta].url} target="_blank" rel="noreferrer">Guia da Meta <ArrowUpRight size={15}/></a></details>
            </>}
            {meta && step===2 && <>
              <p>{items.length} {items.length===1?"recurso encontrado":"recursos encontrados"} com esta credencial.</p>
              <label>Recurso da EBA<select required value={choice} onChange={event=>setChoice(event.target.value)}>
                {items.map(row=><option key={row.id} value={row.id}>{row.name} · {row.phone||row.id}</option>)}</select></label>
              <p>Confirme se o recurso pertence ao workspace EBA Growth.</p>
            </>}
            {meta && step===3 && selected && <dl className="p14-confirmation">
              <div><dt>Serviço</dt><dd>{labels[meta]}</dd></div>
              <div><dt>Recurso</dt><dd>{selected.name} · {selected.phone||selected.id}</dd></div>
              {selected.currency && <div><dt>Moeda</dt><dd>{selected.currency}</dd></div>}
              {selected.timezone && <div><dt>Fuso horário</dt><dd>{selected.timezone}</dd></div>}
              <div><dt>Escopo</dt><dd>{guides[meta].requirement}</dd></div>
            </dl>}
          </div>
          <aside className="p14-connect-help">
            <span className="p14-icon"><Link2 size={22}/></span>
            <h3>Dados consultados</h3>
            {meta?<ul>{fields[meta].map(item=><li key={item}>{item}</li>)}</ul>:
              <p>{google?.description||"A lista de dados aparece ao selecionar um serviço."}</p>}
            {meta && <p>A validação usa o acesso concedido ao recurso. A credencial fica protegida no cofre do HUB.</p>}
            {google && <p>A autorização continua no fluxo Google, usando o cliente e o recurso selecionados.</p>}
          </aside>
        </div>
        {error && <p className="crm-error" role="alert">{error}</p>}
        <div className="p14-actions">
          <button className="crm-secondary" type="button" disabled={busy} onClick={()=>step>0?go(step-1):close()}>{step>0?"Voltar":"Cancelar"}</button>
          <button className="crm-primary" disabled={busy||!app||(step>=2&&!selected)}>
            {busy?"Verificando…":google?"Continuar com Google":step===0?"Avançar":step===1?"Testar acesso":step===2?"Revisar conexão":"Confirmar conexão"}
            <ArrowRight size={16}/>
          </button>
        </div>
      </form>}
    </div>
  </ProjectDialog>;
}
