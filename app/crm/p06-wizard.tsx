"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BarChart3, Building2, CalendarDays, Check, ChevronDown, CircleHelp, ClipboardList, Coins, FileText, Handshake, Layers3, Link2, ListChecks, Megaphone, Pencil, Plus, Rocket, Target, Trash2 } from "lucide-react";
import { FormHeading, FormSteps, SelectionCards, useWorkspaceDialog } from "../workspace/form-patterns";
import { readFormDraft, storeFormDraft } from "../workspace/drafts";
import { type State, dateLabel, money, stages } from "./model";
import { PhoneField } from "./phone-field";
import { normalizePhone } from "./phone";
import { blankDetails, criteria, defaultNeeds, deliverableSuggestions, objectives, starterTemplates, toMoneyCents, type CommercialDetails, type CommercialDraft, type CommercialItem, type CommercialTemplate, type DraftListItem } from "./p06-model";

export type CommercialMenu = { drafts: DraftListItem[]; templates: CommercialTemplate[]; canManage: boolean; canva: boolean };
const steps = ["Oportunidade", "Necessidade", "Proposta", "Próximos passos"] as const;
const descriptions = [
  "Identifique o cliente e organize os primeiros dados da oportunidade.",
  "Entenda o contexto, os desafios e o que o cliente precisa resolver.",
  "Estruture a solução, revise os entregáveis e prepare a proposta.",
  "Defina as próximas ações, o responsável e a data do retorno.",
];
const sources = ["Prospecção", "Indicação", "Espontâneo", "Tráfego pago", "Ex-cliente", "Expansão", "WhatsApp", "Site", "Evento", "Outra"];
const scopeIcons = [FileText, BarChart3, Target, Layers3, Rocket];
const suggestionIcons = [BarChart3, Megaphone, Layers3];
const stageProof = (stage: string) => criteria[stage as keyof typeof criteria];

const draftKey = (member: string) => "hub:p02:crm:" + member + ":create:new:0";
function initial(state: State): CommercialDraft {
  const legacy = readFormDraft(draftKey(state.me));
  const fields = {
    company: "", contact: "", name: "", email: "", phone: "", source: "", service: "", goal: "",
    next: "", due: "", proof: "", channel: "", owner: state.me, stage: "Entrada" as const, monthly: "", once: "", proposalUrl: "",
  };
  for (const key of Object.keys(fields)) {
    const old = legacy?.fields[key];
    if (old && key !== "stage" && key !== "owner") Object.assign(fields, { [key]: old });
  }
  return { step: 0, fields, details: blankDetails() };
}

const freshItem = (label: string, checked = false, customized = false): CommercialItem => (
  { id: crypto.randomUUID(), label, checked, customized }
);
const templateFor = (templates: CommercialTemplate[], scope: string) => templates.find((template) => template.scope.toLowerCase() === scope.toLowerCase());
function applyScope(draft: CommercialDraft, scope: string, template?: CommercialTemplate, carry = false): CommercialDraft {
  const current = draft.details.deliveries[draft.fields.service];
  const existing = draft.details.deliveries[scope];
  const specimens = existing?.items ?? (template?.labels ?? []).map((label) => freshItem(label, true));
  const extras = carry ? current?.items.filter((item) => item.customized && !specimens.some((candidate) => candidate.label === item.label)) ?? [] : [];
  return { ...draft, fields: { ...draft.fields, service: scope }, details: {
    ...draft.details, deliveries: { ...draft.details.deliveries, [scope]: { version: existing?.version ?? template?.version ?? 0, model: existing?.model ?? template?.model ?? "", preview: existing?.preview ?? template?.preview ?? "", items: [...specimens, ...extras.map((item) => ({ ...item, id: crypto.randomUUID() }))].slice(0, 32) } },
  } };
}

function validate(phase: number, d: CommercialDraft, state: State) {
  const { fields: f, details: b } = d;
  if (phase === 0) {
    if (!f.company.trim() && !f.contact && !f.name.trim()) return ["company", "Selecione um cliente ou informe o contato."];
    if (!b.title.trim()) return ["title", "Informe o título da oportunidade."];
    if (Number.isNaN(toMoneyCents(b.estimate))) return ["estimate", "Informe um valor em reais, por exemplo 12.000,00."];
    if (!f.service.trim()) return ["service", "Selecione um serviço ou escopo."];
    if (!f.source) return ["source", "Selecione a origem da oportunidade."];
    if (!f.contact && (f.phone || f.email) && !f.name.trim()) return ["name", "Informe o nome do contato."];
    if (!f.contact && f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return ["email", "Confira o e-mail do contato."];
    if (!f.contact && normalizePhone(f.phone) === null) return ["phone", "Confira o telefone e o DDI."];
    const reachable = state.contacts.some((item) => item.id === f.contact && (item.email || item.phone));
    const knownCompany = !!state.companies.find((company) => company.name === f.company);
    if (!knownCompany && !reachable && !(f.name && (f.email || f.phone)) && !f.channel.trim())
      return ["channel", "Informe como a equipe pode contatar esse cliente."];
  }
  if (phase === 1) {
    if (!b.needs.length) return ["needs", "Escolha pelo menos uma necessidade."];
    if (!b.objective) return ["objective", "Selecione o objetivo da iniciativa."];
    if (!b.scenario.trim()) return ["scenario", "Descreva brevemente o cenário atual."];
    if (!b.outcome.trim()) return ["outcome", "Informe o resultado esperado."];
  }
  if (phase === 2) {
    if (Number.isNaN(toMoneyCents(f.monthly))) return ["monthly", "Confira o valor mensal."];
    if (Number.isNaN(toMoneyCents(f.once))) return ["once", "Confira o valor pontual."];
    if (f.proposalUrl && !/^https:\/\/[^\s/]+/.test(f.proposalUrl)) return ["proposalUrl", "Use um link HTTPS para a proposta."];
  }
  if (phase === 3) {
    if (!f.owner) return ["owner", "Escolha um responsável."];
    if (!f.next.trim()) return ["next", "Defina a próxima ação."];
    if (f.stage !== "Entrada" && !f.proof.trim()) return ["proof", "Registre a evidência da etapa escolhida."];
  }
  return null;
}

function ListEditor({ items, update, checklist = false, suggestions = [] }: {
  items: CommercialItem[]; update: (items: CommercialItem[]) => void; checklist?: boolean; suggestions?: string[];
}) {
  const [editable, setEditable] = useState(false);
  const editRef = useRef<HTMLInputElement>(null);
  const lastCheck = useRef<HTMLInputElement>(null);
  const edit = (id: string, change: Partial<CommercialItem>) => update(items.map((item) => item.id === id ? { ...item, ...change } : item));
  return <section className="p06-panel" data-eba-surface="soft-light">
    <header className="p06-panel-heading"><h3>{checklist ? <ListChecks /> : <Layers3 />} {checklist ? "Checklist de próximos passos" : "Entregáveis do serviço"}</h3>
      <button className="crm-secondary p06-small" type="button" aria-pressed={editable} onClick={() => setEditable(!editable)}><Pencil size={15} />{editable ? "Concluir edição" : "Editar itens"}</button>
    </header>
    {!checklist && <p className="p06-deliverable-help">Marque os entregáveis que entrarão na proposta.</p>}
    <ul className="p06-checklist">
      {items.map((item, i) => <li key={item.id}>
        <input type="checkbox" ref={i === items.length - 1 ? lastCheck : undefined} aria-label={item.label || "Selecionar item " + (i + 1)} checked={item.checked}
          onChange={(event) => edit(item.id, { checked: event.target.checked })} />
        {editable ? <input ref={i === items.length - 1 ? editRef : undefined} type="text" maxLength={240} aria-label={"Nome do item " + (i + 1)}
          value={item.label} onChange={(event) => edit(item.id, { label: event.target.value, customized: true })} /> :
          <span className={checklist && item.checked ? "p06-done" : ""}>{item.label || "Item sem título"}</span>}
        {editable && <button type="button" className="p06-icon" aria-label={"Remover " + (item.label || "item " + (i + 1))}
          onClick={() => update(items.filter((other) => other.id !== item.id))}><Trash2 size={17} /></button>}
      </li>)}
    </ul>
    {!items.length && <p>Adicione {checklist ? "um próximo passo" : "um entregável"} para este escopo.</p>}
    {!checklist && items.length < 32 && suggestions.length > 0 && <details className="p06-disclosure p06-deliverable-suggestions">
      <summary>Sugestões deste escopo <ChevronDown size={17} /></summary>
      <ul>{suggestions.map((label) => <li key={label}>
        <button type="button" className="crm-secondary" aria-label={"Adicionar " + label} onClick={() => {
          update([...items, freshItem(label, true, true)]);
          requestAnimationFrame(() => lastCheck.current?.focus());
        }}><Plus size={16} /> {label}</button>
      </li>)}</ul>
    </details>}
    {items.length < 32 && (!checklist || editable) && <button type="button" className="crm-secondary p06-add" onClick={() => {
      update([...items, freshItem("", !checklist, true)]);
      setEditable(true);
      requestAnimationFrame(() => editRef.current?.focus());
    }}><Plus size={16} /> {checklist ? "Adicionar passo" : "Adicionar entregável personalizado"}</button>}
  </section>;
}

export type ReactivationSeed = { run: string; company: string; contact: string; service: string; next?: string; due?: string };

export function OpportunityWizard({ state, resume, menu, close, saved, reactivation }: {
  state: State; resume?: string; menu?: CommercialMenu; reactivation?: ReactivationSeed; close: () => void; saved: (id: string) => Promise<void>;
}) {
  const titleId = useId(), listId = useId();
  const dialog = useWorkspaceDialog("h2");
  const heading = useRef<HTMLHeadingElement>(null);
  const [d, setDraft] = useState(() => {
    const draft = initial(state);
    if (!reactivation) return draft;
    draft.fields = { ...draft.fields, company: reactivation.company, contact: reactivation.contact, source: "Ex-cliente", next:reactivation.next??"", due:reactivation.due??"" };
    draft.details = { ...draft.details, title: "Retomada · " + reactivation.company, reactivation: reactivation.run };
    return applyScope(draft,reactivation.service,templateFor(menu?.templates ?? starterTemplates,reactivation.service));
  });
  const [id] = useState(() => resume || (!reactivation && readFormDraft(draftKey(state.me))?.id) || crypto.randomUUID());
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [loading, setLoading] = useState(!!resume);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [customNeed, setCustomNeed] = useState("");
  const [changing, setChanging] = useState("");
  const [changingScope, setChangingScope] = useState(false);
  const [includeEdits, setIncludeEdits] = useState(true);
  const [canvaConfirm, setCanvaConfirm] = useState(false);
  const [canvaMessage, setCanvaMessage] = useState("");
  const snapshot = useRef(d);
  const revision = useRef(0);
  const publishRequest = useRef(crypto.randomUUID());
  const pending = useRef(!!reactivation);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const templates = menu?.templates ?? starterTemplates;

  useEffect(() => {
    const controller = new AbortController();
    if (!resume) return;
    fetch("/api/crm/p06?rascunho=" + encodeURIComponent(resume), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error("Rascunho indisponível.");
        const result = await response.json() as { draft: CommercialDraft; revision: number };
        snapshot.current = result.draft;
        revision.current = result.revision;
        setDraft(result.draft);
        setStatus("saved");
        setLoading(false);
      }).catch((problem: Error) => {
        if (!controller.signal.aborted) { setUnavailable(true); setLoading(false); setError(problem.message); }
      });
    return () => controller.abort();
  }, [resume]);
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => { if (pending.current) { event.preventDefault(); event.returnValue = true; } };
    window.addEventListener("beforeunload", before);
    return () => { window.removeEventListener("beforeunload", before); clearTimeout(timer.current); };
  }, []);
  useEffect(() => { if (!loading) heading.current?.focus(); }, [d.step, loading]);

  function flush() {
    clearTimeout(timer.current);
    const work = chain.current.then(async () => {
      const current = snapshot.current;
      if (!pending.current && revision.current > 0) return true;
      setStatus("saving");
      try {
        const response = await fetch("/api/crm/p06", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "draft", value: { id, revision: revision.current, draft: current } }) });
        const data = await response.json() as { revision: number; error?: string };
        if (!response.ok) throw Error(data.error || "Falha ao salvar o rascunho.");
        revision.current = data.revision;
        if (snapshot.current === current) { pending.current = false; setStatus("saved"); }
        storeFormDraft(draftKey(state.me), null);
        return true;
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : "Falha ao salvar o rascunho.");
        setStatus("error");
        return false;
      }
    });
    chain.current = work;
    return work;
  }
  function replace(next: CommercialDraft) {
    pending.current = true;
    snapshot.current = next;
    setDraft(next);
    setError("");
    setStatus("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 500);
  }
  function field<K extends keyof CommercialDraft["fields"]>(key: K, value: CommercialDraft["fields"][K]) {
    const current = snapshot.current;
    replace({ ...current, fields: { ...current.fields, [key]: value } });
  }
  function detail<K extends keyof CommercialDetails>(key: K, value: CommercialDetails[K]) {
    const current = snapshot.current;
    replace({ ...current, details: { ...current.details, [key]: value } });
  }
  async function exit() {
    if (busy) return;
    if (unavailable || (!pending.current && !revision.current)) { close(); return; }
    setBusy(true);
    if (await flush()) close();
    else setBusy(false);
  }
  function focusIssue(field: string) {
    const input = dialog.current?.querySelector<HTMLElement>('[data-crm-field="' + field + '"]');
    for (let parent = input?.parentElement; parent && parent !== dialog.current; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
    input?.focus();
  }
  async function go(step: number, check = true) {
    const problem = check && validate(snapshot.current.step, snapshot.current, state);
    if (problem) {
      setError(problem[1]);
      focusIssue(problem[0]);
      return;
    }
    const previous = snapshot.current.step;
    setChanging("");
    setChangingScope(false);
    replace({ ...snapshot.current, step });
    setBusy(true);
    if (!(await flush())) {
      snapshot.current = { ...snapshot.current, step: previous };
      setDraft(snapshot.current);
    }
    setBusy(false);
  }
  async function publish(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (d.step < 3) { await go(d.step + 1); return; }
    for (let i = 0; i < steps.length; i++) {
      const problem = validate(i, snapshot.current, state);
      if (!problem) continue;
      if (d.step !== i) await go(i, false);
      setError(problem[1]);
      requestAnimationFrame(() => focusIssue(problem[0]));
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!(await flush())) return;
      const response = await fetch("/api/crm", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", deal: id, revision: 0, draftRevision: revision.current, requestId: publishRequest.current, values: {} }) });
      const result = await response.json() as { id?: string; error?: string; contactId?: string };
      if (!response.ok || !result.id) {
        if (response.status < 500) publishRequest.current = crypto.randomUUID();
        if (result.contactId) field("contact", result.contactId);
        throw Error(result.error || "Não foi possível registrar a oportunidade.");
      }
      pending.current = false;
      await saved(result.id);
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Não foi possível registrar a oportunidade."); }
    finally { setBusy(false); }
  }
  async function generateCanva() {
    if (busy) return;
    setBusy(true);
    setCanvaConfirm(false);
    setCanvaMessage("Preparando proposta no Canva…");
    try {
      if (!(await flush())) { setCanvaMessage(""); return; }
      const response = await fetch("/api/crm/p06", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "canva", value: { id, revision: revision.current } }) });
      const job = await response.json() as { id: string; url?: string; provider?: string; error?: string };
      if (!response.ok) throw Error(job.error || "O Canva está indisponível.");
      let url = job.url;
      for (let i = 0; job.provider && !url && i < 6; i++) {
        if (i) await new Promise((done) => setTimeout(done, 1800));
        const check = await fetch("/api/crm/p06?" + new URLSearchParams({ id, canva: job.id }));
        if (!check.ok) break;
        const result = await check.json() as { url?: string; state: string };
        if (result.state === "failed") throw Error("O Canva informou falha na geração. Confira o modelo e tente novamente.");
        url = result.url;
      }
      if (!url) { setCanvaMessage("A geração ainda não foi confirmada. Use a ação novamente para consultar o mesmo pedido."); return; }
      field("proposalUrl", url);
      if (await flush()) setCanvaMessage("Proposta do Canva vinculada.");
    } catch (problem) { setCanvaMessage(problem instanceof Error ? problem.message : "Falha ao gerar a proposta."); }
    finally { setBusy(false); }
  }
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      if (!(await flush())) return;
      const query = new URLSearchParams({ id, arquivo: crypto.randomUUID(), nome: file.name });
      const response = await fetch("/api/crm/p06?" + query, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: file });
      const result = await response.json() as { id: string; name: string; error?: string };
      if (!response.ok) throw Error(result.error || "Não foi possível vincular o PDF.");
      const current = snapshot.current;
      replace({ ...current, details: { ...current.details, pdf: result.id, pdfName: result.name, pdfScope: current.fields.service } });
      await flush();
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Não foi possível vincular o PDF."); }
    finally { setBusy(false); }
  }
  const f = d.fields, b = d.details;
  const scopeUpdate = (scope: string) => {
    if (scope === f.service) return;
    if (d.step === 2 && f.service) { setIncludeEdits(true); setChanging(scope); }
    else replace(applyScope(snapshot.current, scope, templateFor(templates, scope)));
  };
  const scopes = f.service && !templateFor(templates,f.service) ? [...templates,{scope:f.service}] : templates;
  const scopeOptions = scopes.map((item, i) => ({ value: item.scope, label: item.scope, icon: scopeIcons[i % scopeIcons.length] }));

  const deliveries = b.deliveries[f.service];
  const serviceTemplate = templateFor(templates, f.service);
  const estimate = toMoneyCents(b.estimate);
  const contact = state.contacts.find((item) => item.id === f.contact);
  const currentStepLabel = descriptions[d.step];
  const commercialSummary = [
    estimate != null && !Number.isNaN(estimate) ? money(estimate) : "",
    b.closing ? dateLabel(b.closing) : "",
    b.priority !== "Média" ? "Prioridade " + b.priority.toLowerCase() : "",
  ].filter(Boolean).join(" · ");
  const closeAction = () => { if (canvaConfirm) setCanvaConfirm(false); else if (changing) setChanging(""); else if (changingScope) setChangingScope(false); else void exit(); };

  return <dialog className="crm-modal p06-wizard" ref={dialog} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); closeAction(); }}>
    <div className="p06-wizard-top" data-eba-surface="soft-light">
      <FormHeading id={titleId} icon={Handshake} title="Nova oportunidade" description="Registre uma oportunidade e acompanhe sua jornada comercial." close={closeAction} busy={busy} />
      <span className={"p06-save-status " + status} role="status">
        {status === "saved" ? <><Check size={15} /> Rascunho salvo</> : status === "saving" ? "Salvando rascunho…" : status === "error" ? "Gravação pendente" : ""}
      </span>
    </div>
    {loading ? <p className="p06-wizard-main" role="status">Reabrindo rascunho…</p> : unavailable ?
      <p className="p06-wizard-main" role="alert">{error}</p> : <form onSubmit={publish} aria-busy={busy} noValidate>
      <div className="p06-wizard-main">
        <FormSteps title="Progresso do formulário" steps={steps} current={d.step} />
        {d.step > 0 && <div className="p06-summary">
          <span><Building2 />{f.company || contact?.name || f.name}</span><span><Layers3 />{f.service}</span><span><Coins />{Number.isNaN(estimate) ? "A definir" : money(estimate)}</span>
        </div>}
        <h2 ref={heading} tabIndex={-1}>{d.step + 1}. {steps[d.step]}</h2>
        <p className="p06-help">{currentStepLabel}</p>
        <fieldset className="p06-step" disabled={busy}>
          {d.step === 0 && <section className="p06-panel p06-grid" data-eba-surface="soft-light">
            <label className="p06-wide">Cliente <input data-crm-field="company" disabled={!!b.reactivation} list={listId} value={f.company} maxLength={240} placeholder="Selecione ou digite o nome da empresa" onChange={(event) => field("company", event.target.value)} />
              <datalist id={listId}>{state.companies.map((item) => <option key={item.id} value={item.name} />)}</datalist>
            </label>
            <label>Título da oportunidade <input data-crm-field="title" required value={b.title} maxLength={160} placeholder="Ex. Campanha de lançamento" onChange={(event) => detail("title", event.target.value)} /></label>
            <div className="p06-wide" tabIndex={-1} data-crm-field="service"><SelectionCards legend="Serviço ou escopo" items={scopeOptions} value={f.service} onChange={scopeUpdate} /></div>
            <label>Origem <select aria-label="Origem" data-crm-field="source" disabled={!!b.reactivation} required value={f.source} onChange={(event) => field("source", event.target.value)}><option value="">Selecione</option>
              {[...new Set([...(f.source ? [f.source] : []), ...sources])].map((source) => <option key={source}>{source}</option>)}</select></label>
            <details className="p06-wide p06-disclosure"><summary>Contato e canal de entrada <ChevronDown size={17} /></summary>
              <div className="p06-grid">
                {state.contacts.length > 0 && <label className="p06-wide">Contato principal <select disabled={!!b.reactivation} value={f.contact} onChange={(event) => field("contact", event.target.value)}><option value="">Informar contato novo</option>
                  {state.contacts.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.email || item.phone || "Canal a definir"}</option>)}</select></label>}
                {!f.contact && <><label>Nome do contato <input data-crm-field="name" value={f.name} onChange={(event) => field("name", event.target.value)} maxLength={240} /></label>
                  <label>E-mail <input data-crm-field="email" type="email" value={f.email} onChange={(event) => field("email", event.target.value)} maxLength={254} /></label>
                  <div data-crm-field="phone" tabIndex={-1}><PhoneField initial={f.phone} onChange={(value) => field("phone", value)} /></div></>}
                <label className="p06-wide">Como entrar em contato <input data-crm-field="channel" value={f.channel} maxLength={800} placeholder="Ex. Indicação com retorno pelo formulário do site" onChange={(event) => field("channel", event.target.value)} /></label>
              </div>
            </details>
            <details className="p06-wide p06-disclosure">
              <summary><span>Dados comerciais {commercialSummary && <small>{commercialSummary}</small>}</span><ChevronDown size={17} /></summary>
              <div className="p06-grid">
            <label>Valor estimado (R$) <input data-crm-field="estimate" inputMode="decimal" maxLength={16} value={b.estimate} placeholder="Ex. 12.000,00" onChange={(event) => detail("estimate", event.target.value)} /></label>
            <label>Previsão de fechamento <input type="date" value={b.closing} onChange={(event) => detail("closing", event.target.value)} /></label>
                <div className="p06-wide"><SelectionCards compact legend="Prioridade" items={[{ value: "Baixa", label: "Baixa", icon: BarChart3 }, { value: "Média", label: "Média", icon: BarChart3 }, { value: "Alta", label: "Alta", icon: BarChart3 }]} value={b.priority} onChange={(value) => detail("priority", value as CommercialDetails["priority"])} /></div>
              </div>
            </details>
          </section>}
          {d.step === 1 && <>
            <section className="p06-panel p06-grid" data-eba-surface="soft-light">
              <h3 className="p06-wide"><Target /> Diagnóstico comercial</h3>
              <div className="p06-wide" data-crm-field="needs" tabIndex={-1}>
                <p>Principais necessidades</p>
                <div className="p06-tags">{[...new Set([...defaultNeeds, ...b.needs])].map((value) => <button type="button" key={value} aria-pressed={b.needs.includes(value)} className="crm-secondary hub-filter-chip"
                  onClick={() => detail("needs", b.needs.includes(value) ? b.needs.filter((item) => item !== value) : [...b.needs, value].slice(0, 12))}>{b.needs.includes(value) && <Check size={14} />}{value}</button>)}</div>
                <div className="p06-inline"><input aria-label="Outra necessidade" maxLength={64} value={customNeed} onChange={(event) => setCustomNeed(event.target.value)} placeholder="Outra necessidade" />
                  <button className="crm-secondary" type="button" disabled={!customNeed.trim() || b.needs.length >= 12} onClick={() => { detail("needs", [...new Set([...b.needs, customNeed.trim()])]); setCustomNeed(""); }}><Plus size={16} /> Adicionar</button></div>
              </div>
              <div className="p06-wide" data-crm-field="objective" tabIndex={-1}>
                <SelectionCards legend="Objetivo da iniciativa" items={objectives.map((label, index) => ({ value: label, label, icon: suggestionIcons[index] }))}
                  value={b.objective} onChange={(value) => detail("objective", value)} />
              </div>
              <label>Cenário ou problema atual <textarea data-crm-field="scenario" required rows={4} maxLength={2500} value={b.scenario} onChange={(event) => detail("scenario", event.target.value)} /></label>
              <label>Resultado esperado <textarea data-crm-field="outcome" required rows={4} value={b.outcome} maxLength={2500} onChange={(event) => detail("outcome", event.target.value)} /></label>
            </section>
            <details className="p06-panel p06-disclosure" data-eba-surface="soft-light"><summary><CircleHelp size={17} /> Informações complementares <ChevronDown size={17} /></summary>
              <label>Observações do diagnóstico <textarea rows={3} maxLength={2500} value={b.extra} onChange={(event) => detail("extra", event.target.value)} /></label></details>
          </>}
          {d.step === 2 && <>
            <section className="p06-panel" data-eba-surface="soft-light"><div className="p06-panel-heading"><h3><Layers3 /> {f.service || "Escopo da proposta"}</h3>
                <button className="crm-secondary" type="button" aria-expanded={changingScope} onClick={() => {
                  setChangingScope(!changingScope); setChanging("");
                }}>{changingScope ? "Fechar seleção" : "Alterar escopo"}</button></div>
              {(changingScope || !f.service) && <SelectionCards legend="Escolha o escopo" items={scopeOptions} value={f.service} onChange={scopeUpdate} />}
              {changing && <div className="p06-confirm" role="group" aria-label="Confirmar troca de escopo">
                <p>Trocar para <strong>{changing}</strong> e carregar os entregáveis desse escopo?</p>
                <label className="p06-checkbox"><input type="checkbox" checked={includeEdits} onChange={(event) => setIncludeEdits(event.target.checked)} /> Levar itens editados e complementares</label>
                <div className="p06-inline"><button type="button" className="crm-secondary" onClick={() => setChanging("")}>Cancelar troca</button>
                  <button type="button" className="crm-primary" onClick={() => { replace(applyScope(snapshot.current, changing, templateFor(templates, changing), includeEdits)); setChanging(""); setChangingScope(false); }}>Confirmar escopo</button></div>
              </div>}
            </section>
            <div className="p06-split">
              <ListEditor key={f.service} items={deliveries?.items ?? []} suggestions={deliverableSuggestions(f.service, serviceTemplate, deliveries)}
                update={(items) => detail("deliveries", { ...b.deliveries, [f.service]: {
                  ...(deliveries ?? { version: serviceTemplate?.version ?? 0, model: serviceTemplate?.model, preview: serviceTemplate?.preview }),
                  items,
                } })} />
              <section className="p06-panel p06-template" data-eba-surface="soft-light"><h3><FileText /> Template da proposta</h3>
                <div className="p06-cover" style={deliveries?.preview ? { backgroundImage: `url(${JSON.stringify(deliveries.preview)})` } : undefined}><span>HUB EBA</span><strong>Proposta comercial</strong><small>{f.service}</small></div>
                {deliveries?.model ? <a href={deliveries.model} target="_blank" rel="noreferrer" className="crm-secondary"><Link2 size={16} /> Abrir modelo no Canva</a> : <p>Configure um modelo para este escopo em Templates e critérios.</p>}
                {menu?.canva && deliveries?.model?.includes("/brand/brand-templates/") ? <>
                  <button className="crm-secondary" type="button" onClick={() => setCanvaConfirm(true)}>Gerar no Canva</button>
                  {canvaConfirm && <div className="p06-confirm">
                    <p>Enviar cliente, título, escopo, entregáveis e condições comerciais ao Canva para criar uma proposta?</p>
                    <div className="p06-inline"><button className="crm-secondary" type="button" onClick={() => setCanvaConfirm(false)}>Cancelar</button>
                      <button className="crm-primary" type="button" onClick={() => void generateCanva()}>Gerar proposta</button></div>
                  </div>}
                  {canvaMessage && <p role="status">{canvaMessage}</p>}
                </> : <p className="p06-help">A geração no Canva depende da integração e de um modelo de marca.</p>}
                {f.proposalUrl.startsWith("https://") && <a className="operation-action" href={f.proposalUrl} target="_blank" rel="noreferrer">Abrir proposta vinculada</a>}
                <label className="p06-file">Vincular PDF <input type="file" accept="application/pdf,.pdf" onChange={(event) => { void upload(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} /></label>
                {b.pdf && <a href={"/api/crm/p06?" + new URLSearchParams({ id, arquivo: b.pdf })} className="operation-action">{b.pdfName}{b.pdfScope !== f.service ? " · Revisar após troca de escopo" : ""}</a>}
              </section>
            </div>
            <section className="p06-panel p06-grid p06-terms" data-eba-surface="soft-light"><h3 className="p06-wide"><Coins /> Condições comerciais</h3>
              <label>Valor pontual (R$) <input data-crm-field="once" inputMode="decimal" maxLength={16} value={f.once} onChange={(event) => field("once", event.target.value)} /></label>
              <label>Mensalidade (R$) <input data-crm-field="monthly" inputMode="decimal" maxLength={16} value={f.monthly} onChange={(event) => field("monthly", event.target.value)} /></label>
              <label>Recorrência <select value={b.recurrence} onChange={(event) => detail("recurrence", event.target.value)}><option value="">A definir</option><option>Pontual</option><option>Mensal</option><option>Trimestral</option><option>Anual</option><option>Híbrida</option></select></label>
              <label>Prazo de entrega inicial <input value={b.deliveryTime} maxLength={100} placeholder="Ex. 15 dias úteis" onChange={(event) => detail("deliveryTime", event.target.value)} /></label>
              {b.estimate && <button type="button" className="crm-secondary" onClick={() => field(b.recurrence === "Mensal" ? "monthly" : "once", b.estimate)}>Usar valor estimado</button>}
              <label className="p06-wide">Condições de pagamento <textarea rows={2} value={b.payment} maxLength={800} onChange={(event) => detail("payment", event.target.value)} /></label>
            </section>
            <details className="p06-panel p06-disclosure" data-eba-surface="soft-light" open={!!b.summary}><summary><ClipboardList size={17} /> Resumo da proposta <ChevronDown size={17} /></summary>
              <label>Resumo <textarea rows={3} value={b.summary} maxLength={500} onChange={(event) => detail("summary", event.target.value)} /></label><small>{b.summary.length} / 500</small></details>
            <details className="p06-panel p06-disclosure" data-eba-surface="soft-light"><summary>Link de uma proposta pronta <ChevronDown size={17} /></summary>
              <label>Link HTTPS <input data-crm-field="proposalUrl" type="url" maxLength={2048} value={f.proposalUrl} onChange={(event) => field("proposalUrl", event.target.value)} /></label></details>
          </>}
          {d.step === 3 && <>
            <section className="p06-panel p06-grid" data-eba-surface="soft-light">
              <h3 className="p06-wide"><CalendarDays /> Acompanhamento da oportunidade</h3>
                <label>Responsável <select aria-label="Responsável" data-crm-field="owner" value={f.owner} onChange={(event) => field("owner", event.target.value)}>{state.members.filter((item) => state.admin || item.id === state.me).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label>Próxima ação <input data-crm-field="next" required value={f.next} maxLength={2500} onChange={(event) => field("next", event.target.value)} /></label>
                <label>Data do retorno <input type="date" value={f.due} onChange={(event) => field("due", event.target.value)} /></label>
              <details className="p06-disclosure p06-wide" open={f.stage !== "Entrada"}>
                <summary>Etapa comercial · {f.stage}<ChevronDown size={17} /></summary>
                <label>Etapa comercial <select aria-label="Etapa comercial" value={f.stage} onChange={(event) => field("stage", event.target.value as CommercialDraft["fields"]["stage"])}>{stages.map((stage) => <option key={stage}>{stage}</option>)}</select></label>
                {f.stage !== "Entrada" && <label>Evidência da etapa <small>{stageProof(f.stage)} Inclua o motivo se for entrar direto nesta etapa.</small>
                  <textarea data-crm-field="proof" maxLength={800} rows={3} value={f.proof} onChange={(event) => field("proof", event.target.value)} /></label>}
              </details>
            </section>
            <ListEditor items={b.checklist} update={(items) => detail("checklist", items)} checklist />
            <details className="p06-panel p06-disclosure" data-eba-surface="soft-light"><summary>Observações e histórico <ChevronDown size={17} /></summary>
              <label>Observações (opcional) <textarea rows={3} value={b.notes} maxLength={2500} onChange={(event) => detail("notes", event.target.value)} /></label>
              <p>As interações registradas na oportunidade aparecerão aqui.</p>
            </details>
          </>}
        </fieldset>
      </div>
      {error && <p className="crm-error p06-wizard-error" role="alert">{error}{status === "error" && <button type="button" className="crm-secondary" onClick={() => { setError(""); void flush(); }}>Tentar novamente</button>}</p>}
      <footer className="p06-wizard-footer">
        <button type="button" className="crm-secondary" onClick={() => void exit()} disabled={busy}>Salvar e sair</button>
        <div>{d.step > 0 && <button type="button" className="crm-secondary" onClick={() => void go(d.step - 1, false)} disabled={busy}><ArrowLeft size={16} /> Voltar</button>}
          <button className="crm-primary" disabled={busy || !!changing}>{d.step < 3 ? <>Avançar <ArrowRight size={16} /></> : <><Check size={17} /> Salvar oportunidade</>}</button></div>
      </footer>
    </form>}
  </dialog>;
}
