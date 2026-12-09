"use client";

import { useId, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, Check, ClipboardList, Copy, Flag, Handshake, Layers3, Plus, RefreshCw, Star, Target, Trash2, UsersRound, type LucideIcon } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { FormHeading, FormSteps, SelectionCards, useWorkspaceDialog } from "../workspace/form-patterns";
import { dateLabel, displayRate, metricLabel, niches, pico, profileFor, reading, suggestions, templates, today, type Account, type Portfolio, type Stage } from "./model";
import { commitP10, useDraft } from "./p10-data";
import { blankOnboarding, blankPlan, p10Url, priorityLevels, relationships, stages, suggestionsByStage,
  type ClientRecord, type Commitment, type Onboarding, type P10Data, type Plan, type Suggestion } from "./p10-model";
import { P10Panel, stageCards, Stages } from "./p10-portfolio";
import { nameOf } from "./views";

export function Dialog({ title, icon, description, close, busy = false, children, drawer = false }: {
  title: string; icon: LucideIcon; description?: string; close: () => void; busy?: boolean; children: ReactNode; drawer?: boolean;
}) {
  const id = useId();
  const dialog = useWorkspaceDialog(".hub-form-heading h2");
  return <dialog ref={dialog} className={"crm-modal p10-dialog " + (drawer ? "p10-drawer" : "p10-wizard")}
    aria-labelledby={id} onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
    <AccentSurface tone="quiet" className="p10-form-head"><FormHeading id={id} icon={icon} title={title} description={description} busy={busy} close={close} /></AccentSurface>
    {children}
  </dialog>;
}

export function Members({ data, value, onChange, label = "Responsável", required = false }: {
  data: Portfolio; value: string; onChange: (value: string) => void; label?: string; required?: boolean;
}) {
  return <label>{label}<select required={required} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">Selecione</option>{data.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
  </select></label>;
}

const setupSteps = ["Informações", "Serviço", "Situação atual", "Objetivo e meta"];
const relationshipCards = relationships.map((value, i) => ({ value, label: value, icon: [Handshake, RefreshCw, Star][i],
  description: ["Início da parceria", "Novos objetivos para uma conta atendida", "Parceria de longo prazo"][i] }));

function setupRequired(value: Onboarding, step: number) {
  if (step === 0) return !!(value.name.trim() && value.owner && value.segment.trim());
  if (step === 1) return !!value.service.trim();
  if (step === 2) return !!value.situation.trim();
  return !!(value.objective.trim() && /^\d+(\.\d{1,2})?$/.test(value.target) && Number(value.target) <= 100);
}

export function OnboardingWizard({ account, data, p10, saved }: {
  account?: Account; data: Portfolio; p10?: P10Data; saved: (company?: string) => void;
}) {
  const company = account?.company || "";
  const record = p10?.records.onboarding.find((r) => r.company === company && (company || !r.data.complete));
  const [id] = useState(() => record?.id || account?.company || crypto.randomUUID());
  const profile = account ? profileFor(data, company) : undefined;
  const contact = p10?.contacts.find((c) => c.company === company);
  const base = record ? {
    ...record.data,
    ...(record.data.complete && profile ? { stage: profile.stage, target: String(profile.target), metric: profile.metric,
      niche: profile.niche, owner: profile.owner } : {}),
  } : {
    ...blankOnboarding, name: account?.name || "", owner: profile?.owner || account?.contracts[0]?.lead || data.me,
    stage: profile?.stage || pico[0], niche: profile?.niche || blankOnboarding.niche, metric: profile?.metric ?? 0,
    target: profile ? String(profile.target) : "", situation: profile?.diagnosis[profile.stage] || "",
    service: account?.contracts[0]?.scope || "", objective: account?.contracts[0]?.goal || "",
    contact: contact?.name || "", email: contact?.email || "", phone: contact?.phone || "",
  };
  const { value, setValue, save, status, error } = useDraft("onboarding", id, company, base, record?.revision || 0);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  function update<K extends keyof Onboarding>(key: K, next: Onboarding[K]) {
    setValue((old) => ({ ...old, [key]: next }));
  }
  async function persist(next: Onboarding, finish = false, exit = false) {
    if (busy) return;
    setBusy(true);
    try {
      const receipt = await save(next, finish || exit);
      setValue(next);
      setIssue("");
      if (finish || exit) saved(finish ? receipt?.company || company : undefined);
    } catch {} finally { setBusy(false); }
  }
  function advance() {
    const missing = setupSteps.findIndex((_, i) => i <= value.step && !setupRequired(value, i));
    if (missing >= 0) {
      setIssue("Preencha os campos obrigatórios para continuar.");
      if (missing !== value.step) update("step", missing);
      return;
    }
    const finish = value.step === 3;
    void persist({ ...value, step: finish ? value.step : value.step + 1, complete: finish || value.complete }, finish);
  }
  return <Dialog title="Configuração inicial do cliente" icon={UsersRound}
    description="Estabeleça o contexto da conta e o objetivo de crescimento." close={() => void persist(value, false, true)} busy={busy}>
    <form className="p10-form" onSubmit={(e) => { e.preventDefault(); advance(); }}>
      <FormSteps title="Etapas de configuração" steps={setupSteps} current={value.step} />
      <section className="p10-panel p10-form-panel" aria-labelledby="p10-setup-step">
        <h3 id="p10-setup-step">{value.step + 1}. {setupSteps[value.step]}</h3>
        {value.step === 0 && <>
          <div className="p10-fields">
            <label>Nome da empresa<input required value={value.name} readOnly={!!account} maxLength={240} onChange={(e) => update("name", e.target.value)} /></label>
            <label>Segmento / nicho<input required value={value.segment} maxLength={240} onChange={(e) => update("segment", e.target.value)} /></label>
            <Members data={data} value={value.owner} onChange={(owner) => update("owner", owner)} label="Responsável interno" required />
            <label>Contato principal<input value={value.contact} maxLength={240} onChange={(e) => update("contact", e.target.value)} /></label>
            <label>E-mail do contato<input type="email" value={value.email} onChange={(e) => update("email", e.target.value)} /></label>
            <label>Telefone do contato<input type="tel" value={value.phone} maxLength={240} onChange={(e) => update("phone", e.target.value)} /></label>
          </div>
          <SelectionCards legend="Tipo de relacionamento" items={relationshipCards} value={value.relationship} onChange={(v) => update("relationship", v as Onboarding["relationship"])} />
        </>}
        {value.step === 1 && <div className="p10-fields">
          <label>Serviço ou escopo<input required maxLength={240} value={value.service} onChange={(e) => update("service", e.target.value)} /></label>
          <label>Ciclo de acompanhamento<input maxLength={240} value={value.cycle} onChange={(e) => update("cycle", e.target.value)} placeholder="Ex. Mensal" /></label>
          {account?.contracts.length ? <p className="p10-span">O escopo foi preenchido com os dados do CRM. Consulte todos os contratos na ficha do cliente.</p> : null}
        </div>}
        {value.step === 2 && <label>Situação atual<textarea required maxLength={3000} rows={6} value={value.situation}
          placeholder="Registre o contexto do negócio, o desafio atual e evidências úteis."
          onChange={(e) => update("situation", e.target.value)} /></label>}
        {value.step === 3 && <>
          <SelectionCards legend="Foco inicial no Método PICO" compact items={stageCards} value={value.stage} onChange={(v) => update("stage", v as Stage)} />
          <label>Objetivo da parceria<textarea required rows={3} maxLength={3000} value={value.objective} onChange={(e) => update("objective", e.target.value)} /></label>
          <div className="p10-fields">
            <label>Modelo de funil<select value={value.niche} onChange={(e) => update("niche", e.target.value as Onboarding["niche"])}>
              {niches.map((n) => <option key={n} value={n}>{templates[n].name}</option>)}</select></label>
            <label>Indicador principal<select value={value.metric} onChange={(e) => update("metric", Number(e.target.value))}>
              {Array.from({ length: 4 }, (_, i) => <option value={i} key={i}>{metricLabel(value.niche, i)}</option>)}</select></label>
            <label>Meta de 90 dias (%)<input type="number" min="0" max="100" step="0.01" required value={value.target} onChange={(e) => update("target", e.target.value)} /></label>
          </div>
        </>}
      </section>
      {(issue || error) && <p className="crm-error" role="alert">{issue || error}</p>}
      <footer className="p10-form-footer">
        <button type="button" className="crm-secondary" disabled={busy} onClick={() => void persist(value, false, true)}>Salvar e sair</button>
        <span role="status">{status || `Etapa ${value.step + 1} de 4`}</span>
        <div>{value.step > 0 && <button type="button" className="crm-secondary" disabled={busy} onClick={() => void persist({ ...value, step: value.step - 1 })}><ArrowLeft size={16} /> Voltar</button>}
          <button className="crm-primary" disabled={busy}>{value.step === 3 ? "Concluir configuração" : "Continuar"} <ArrowRight size={16} /></button></div>
      </footer>
    </form>
  </Dialog>;
}

export function EditableActions({ actions, onChange, data, owner, decisionOptions = [], onTask }: {
  actions: Commitment[]; onChange: (actions: Commitment[]) => void; data: Portfolio; owner: string;
  decisionOptions?: { id: string; title: string }[]; onTask?: (action: Commitment) => void;
}) {
  const update = (id: string, change: Partial<Commitment>) => onChange(actions.map((a) => a.id === id ? { ...a, ...change } : a));
  return <div className="p10-editable-actions">
    {actions.map((action, index) => <div key={action.id} className="p10-action-form">
      <label className="p10-action-done"><input type="checkbox" checked={action.task ? action.taskStatus === "Concluída" : action.done}
        disabled={!!action.task} aria-label={`Concluir compromisso ${index + 1}`} onChange={(e) => update(action.id, { done: e.target.checked })} /></label>
      <label className="p10-action-title">Ação {index + 1}<input maxLength={240} value={action.title} readOnly={!!action.task}
        onChange={(e) => update(action.id, { title: e.target.value })} /></label>
      {action.task ? <p><a className="operation-action" href={"/execucao?" + new URLSearchParams({ tarefa: action.task })}>Abrir tarefa <ArrowRight size={16} /></a>
        <small>{action.taskStatus || "Criada"}</small></p> : <>
        <Members data={data} value={action.owner} onChange={(owner) => update(action.id, { owner })} />
        <label>Prazo<input type="date" value={action.due} onChange={(e) => update(action.id, { due: e.target.value })} /></label>
        {decisionOptions.length > 0 && <label>Decisão vinculada<select value={action.decision || ""} onChange={(e) => update(action.id, { decision: e.target.value || undefined })}><option value="">Sem decisão</option>
          {decisionOptions.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>}
        {onTask && !action.done && action.title.trim() ? <button type="button" className="crm-secondary" onClick={() => onTask(action)}>Criar tarefa</button> : null}
        <button type="button" className="hub-icon-button" aria-label={`Remover ação ${index + 1}`} onClick={() => onChange(actions.filter((a) => a.id !== action.id))}><Trash2 size={17} /></button>
      </>}
    </div>)}
    {actions.length < 40 && <button className="crm-secondary" type="button" onClick={() => onChange([...actions, { id: crypto.randomUUID(), title: "", owner, due: "", done: false }])}><Plus size={16} /> Adicionar ação</button>}
  </div>;
}

function PlanEditor({ account, data, p10, record, prefilled, close, refresh }: {
  account: Account; data: Portfolio; p10: P10Data; record?: ClientRecord<"plan">; prefilled?: Plan; close: () => void; refresh: () => void;
}) {
  const focus = profileFor(data, account.company)?.stage || pico[0];
  const [id] = useState(() => record?.id || crypto.randomUUID());
  const [plan, setPlan] = useState(record?.data || prefilled || { ...blankPlan, stage: focus, owner: data.me, start: today() });
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = <K extends keyof Plan>(k: K, v: Plan[K]) => setPlan((p) => ({ ...p, [k]: v }));
  const labels = ["Situação e foco", "Objetivo e indicador", "Ações e responsáveis"];
  async function submit() {
    if (step < 2) { setStep(step + 1); return; }
    setBusy(true);
    try {
      await commitP10({ command: crypto.randomUUID(), id, company: account.company, revision: record?.revision || 0, kind: "plan", data: plan });
      refresh(); close();
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <Dialog title={record ? "Editar plano de crescimento" : "Novo plano de crescimento"} icon={Flag}
    description={account.name} close={close} busy={busy}>
    <form className="p10-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <FormSteps title="Etapas do plano" steps={labels} current={step} />
      <div className="p10-panel p10-form-panel">
        {step === 0 && <>
          <label>Título do plano<input required value={plan.title} onChange={(e) => change("title", e.target.value)} /></label>
          <SelectionCards legend="Foco do plano" compact value={plan.stage} items={stageCards} onChange={(v) => change("stage", v as Stage)} />
          <label>Situação atual<textarea rows={4} value={plan.situation} onChange={(e) => change("situation", e.target.value)} /></label>
          <label>Projeto vinculado (opcional)<select value={plan.project} onChange={(e) => change("project", e.target.value)}>
            <option value="">Sem projeto</option>{p10.projects.filter((p) => p.company === account.company).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
          {!record && <button type="button" className="crm-secondary" onClick={() => setPlan((p) => ({ ...p, situation: p.situation || profileFor(data, account.company)?.diagnosis[p.stage] || "",
            actions: p.actions.length ? p.actions : suggestionsByStage[p.stage].slice(0, 2).map((title) => ({ id: crypto.randomUUID(), title, done: false, due: "", owner: p.owner })) }))}><Copy size={16} /> Usar modelo da etapa</button>}
        </>}
        {step === 1 && <div className="p10-fields">
          <label className="p10-span">Objetivo<input required value={plan.objective} onChange={(e) => change("objective", e.target.value)} /></label>
          <label>Indicador<input required value={plan.metric} onChange={(e) => change("metric", e.target.value)} /></label>
          <label>Meta<input required value={plan.target} onChange={(e) => change("target", e.target.value)} placeholder="Ex. 20 oportunidades qualificadas" /></label>
          <label>Início<input type="date" required value={plan.start} onChange={(e) => change("start", e.target.value)} /></label>
          <label>Fim do ciclo<input type="date" min={plan.start} required value={plan.due} onChange={(e) => change("due", e.target.value)} /></label>
        </div>}
        {step === 2 && <><Members data={data} value={plan.owner} onChange={(v) => change("owner", v)} required />
          <EditableActions data={data} actions={plan.actions} owner={plan.owner}
            onChange={(actions) => change("actions", actions)} /></>}
      </div>
      {error && <p className="crm-error" role="alert">{error}</p>}
      <footer className="p10-form-footer">
        <button type="button" className="crm-secondary" onClick={step ? () => setStep(step - 1) : close}>{step ? "Voltar" : "Cancelar"}</button>
        <button className="crm-primary" disabled={busy}>{step === 2 ? "Salvar plano" : "Continuar"} <ArrowRight size={16} /></button>
      </footer>
    </form>
  </Dialog>;
}

function SuggestionEditor({ record, stage, close, refresh }: { record?: ClientRecord<"suggestion">; stage: Stage; close: () => void; refresh: () => void }) {
  const [id] = useState(() => record?.id || crypto.randomUUID());
  const [inputs, setInputs] = useState<Suggestion>(record?.data || { title: "", stage, service: "", criteria: "", priority: "Média" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const patch = (change: Partial<Suggestion>) => setInputs((old) => ({ ...old, ...change }));
  return <Dialog title={record ? "Editar sugestão" : "Adicionar sugestão"} icon={Layers3} close={close} busy={busy} drawer>
    <form className="p10-form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      try {
        await commitP10({ kind: "suggestion", id, company: "", revision: record?.revision || 0, command: crypto.randomUUID(), data: inputs });
        refresh(); close();
      } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
    }}>
      <div className="p10-fields">
        <label className="p10-span">Título<input required value={inputs.title} onChange={(e) => patch({ title: e.target.value })} /></label>
        <label>Etapa<select value={inputs.stage} onChange={(e) => patch({ stage: e.target.value as Stage })}>{pico.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label>Prioridade<select value={inputs.priority} onChange={(e) => patch({ priority: e.target.value as Suggestion["priority"] })}>{priorityLevels.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label>Serviço (opcional)<input value={inputs.service} onChange={(e) => patch({ service: e.target.value })} /></label>
        <label className="p10-span">Critérios de aplicação<input required value={inputs.criteria} onChange={(e) => patch({ criteria: e.target.value })} /></label>
      </div>
      {error && <p className="crm-error" role="alert">{error}</p>}
      <footer className="p10-form-footer"><button type="button" className="crm-secondary" onClick={close}>Cancelar</button><button className="crm-primary" disabled={busy}>Salvar sugestão</button></footer>
    </form>
  </Dialog>;
}

export function Growth({ account, data, p10, journey, refresh }: { account: Account; data: Portfolio; p10: P10Data; journey: boolean; refresh: () => void }) {
  const profile = profileFor(data, account.company);
  const [picked, setPicked] = useState<Stage>();
  const [newPlan, setNewPlan] = useState<{ record?: ClientRecord<"plan">; prefilled?: Plan }>();
  const [suggestionEdit, setSuggestionEdit] = useState<{ record?: ClientRecord<"suggestion">; stage: Stage }>();
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"etapa" | "todas" | "aplicadas">("etapa");
  const selected = picked || profile?.stage || pico[0];
  const plans = p10.records.plan.filter((r) => r.company === account.company);
  const activePlans = plans.filter((r) => r.data.stage === selected);
  const focus = p10.records.focus.find((r) => r.company === account.company);
  const accountService = p10.records.onboarding.find((r) => r.company === account.company)?.data.service || account.contracts[0]?.scope || "";
  const measurement = data.measurements.filter((m) => m.company === account.company).sort((a, b) => b.week.localeCompare(a.week))[0];
  const rate = profile && reading(measurement, profile.metric);
  const actions = activePlans.flatMap((p) => p.data.actions);
  const cycle = activePlans.find(({ data: p }) => p.start <= today() && p.due >= today())?.data;
  const elapsed = cycle ? Math.floor((Date.parse(today()) - Date.parse(cycle.start)) / 86_400_000) : null;
  const radar = profile ? suggestions(data, { ...profile, stage: selected }) : [];
  const applied = new Set(plans.flatMap((p) => p.data.actions.map((a) => a.suggestion)));
  function applySuggestion(suggestion: Suggestion, id: string) {
    const current = plans.find((p) => p.data.stage === suggestion.stage && p.data.start <= today() && p.data.due >= today());
    const seed = current?.data || { ...blankPlan, stage: suggestion.stage, owner: data.me, start: today() };
    const next = { ...seed, actions: [...seed.actions, { id: crypto.randomUUID(), title: suggestion.title, owner: seed.owner, due: "", done: false, suggestion: id }] };
    setNewPlan({ record: current ? { ...current, data: next } : undefined, prefilled: next });
  }
  return <section className="p10-growth">
    <AccentSurface tone="quiet" className="p10-panel p10-section-head"><div>
      <h2>{journey ? "Jornada visual do Método PICO" : "Planos de crescimento"}</h2>
      <p>{journey ? "Explore as quatro etapas e acompanhe o foco atual da conta." : "Transforme o objetivo do ciclo em ações com responsáveis e prazos."}</p>
    </div><button type="button" className="crm-primary" onClick={() => setNewPlan({})}><Plus size={17} /> Novo plano</button></AccentSurface>
    {journey && <>
      <Stages active={profile?.stage} selected={selected} select={setPicked} detail />
      <section className="p10-panel p10-focus-summary">
        <div><span>Etapa atual</span><strong>{profile?.stage || "A configurar"}</strong>{focus && <small>{focus.data.reason} · {nameOf(data, focus.author)}</small>}</div>
        <div><span>Indicador principal</span><strong>{rate?.rate == null ? "Sem medição" : displayRate(rate.rate)}</strong>
          {measurement && <a href={p10Url(account.company, "resultados") + "&semana=" + measurement.week + "&versao=" + measurement.version}>Ver medição · v{measurement.version}</a>}</div>
        <div><span>Meta da conta</span><strong>{profile ? displayRate(profile.target) : "A definir"}</strong>
          {profile && <small>{metricLabel(profile.niche, profile.metric)}</small>}</div>
        {profile?.stage !== selected && profile && <button type="button" className="crm-secondary" onClick={() => setReview(true)}>Definir como foco</button>}
      </section>
      <div className="p10-columns">
        <P10Panel title={`Ações em ${selected}`} icon={ClipboardList}>
          {actions.length ? <><progress aria-label="Ações concluídas" value={actions.filter((a) => a.done).length} max={actions.length} />
            <small>{actions.filter((a) => a.done).length} de {actions.length} concluídas</small>
            <ul className="p10-rows">{actions.map((a) => <li key={a.id}><span>{a.done && <Check size={16} />}{a.title}<small>{dateLabel(a.due)}</small></span></li>)}</ul></>
            : <p className="operation-empty">Nenhuma ação no plano desta etapa.</p>}
        </P10Panel>
        <P10Panel title="Marcos do ciclo" icon={Flag}>
          {cycle && <p><b>{elapsed} {elapsed === 1 ? "dia" : "dias"} no ciclo</b> · {cycle.objective}</p>}
          {activePlans.length ? <ul className="p10-rows">{activePlans.map((r) => <li key={r.id}><button type="button" onClick={() => setNewPlan({ record: r })}><CalendarDays size={16} />{r.data.title}<small>{dateLabel(r.data.due)}</small></button></li>)}</ul> : <p className="operation-empty">Crie um plano para definir o período do ciclo.</p>}
        </P10Panel>
      </div>
    </>}
    {!journey && <P10Panel title="Planos da conta" icon={Flag}>
      {plans.length ? <ul className="p10-rows">{plans.map((r) => <li key={r.id}><div>
        <button type="button" onClick={() => setNewPlan({ record: r })}><Flag size={16} /><span><b>{r.data.title}</b><small>{r.data.stage} · {r.data.objective}</small></span><small>{dateLabel(r.data.due)}</small></button>
        {r.data.project && <a className="operation-action" href={"/projetos?id=" + encodeURIComponent(r.data.project)}>Abrir projeto <ArrowRight size={15} /></a>}
      </div></li>)}</ul> : <p className="operation-empty">Nenhum plano registrado nesta conta.</p>}
    </P10Panel>}
    <P10Panel title="Sugestões práticas por etapa PICO" icon={Layers3}>
      <div className="p10-switch" aria-label="Visão do repertório">
        <button type="button" aria-pressed={mode === "etapa"} onClick={() => setMode("etapa")}>Visão por etapa</button>
        <button type="button" aria-pressed={mode === "todas"} onClick={() => setMode("todas")}>Todas as sugestões</button>
        <button type="button" aria-pressed={mode === "aplicadas"} onClick={() => setMode("aplicadas")}>Aplicadas</button>
      </div>
      <p>Repertório da equipe. Confira os critérios antes de incluir uma ação no plano.</p>
      {(mode === "etapa" ? [selected] : pico).map((stage) => {
        const builtIn = suggestionsByStage[stage].map((title, index) => ({ id: stage + "-" + index,
          data: { title, stage, criteria: stages[stage], service: "", priority: index ? "Média" as const : "Alta" as const } }));
        const custom = p10.records.suggestion.filter((r) => r.data.stage === stage && (!r.data.service || accountService.toLowerCase().includes(r.data.service.toLowerCase()) || data.canClose));
        const rows = [...builtIn, ...custom].filter((r) => mode !== "aplicadas" || applied.has(r.id));
        if (!rows.length) return null;
        return <div className="p10-suggestion" key={stage}>
          <AccentSurface tone="quiet" className="p10-suggestion-stage"><span>{stage[0]}</span><h3>{stage}</h3><p>{stages[stage]}</p></AccentSurface>
          <div><ul className="p10-rows">{rows.map((r) => <li key={r.id}>
            <div><span><b>{r.data.title}</b><small>{r.data.criteria}{r.data.service ? " · " + r.data.service : ""}</small></span>
              <span className="p10-badge" data-status={r.data.priority}>{r.data.priority}</span>
              <button type="button" className="crm-secondary" disabled={applied.has(r.id)} onClick={() => applySuggestion(r.data, r.id)}>{applied.has(r.id) ? "Aplicada" : "Aplicar"}</button>
              {data.canClose && "revision" in r && <button type="button" className="crm-secondary" onClick={() => setSuggestionEdit({ stage, record: r as ClientRecord<"suggestion"> })}>Editar</button>}
            </div></li>)}</ul>
            {data.canClose && <button type="button" className="operation-action" onClick={() => setSuggestionEdit({ stage })}><Plus size={16} /> Adicionar ao repertório</button>}
          </div>
        </div>;
      })}
      {mode === "aplicadas" && !applied.size && <p className="operation-empty">Nenhuma sugestão aplicada nesta conta.</p>}
    </P10Panel>
    {journey && radar.length > 0 && <P10Panel title="Análises do Radar para esta etapa" icon={Target}>
      <p>Resultados analisados que correspondem ao nicho e à etapa. Consulte a fonte antes de registrar uma decisão.</p>
      <ul className="p10-rows">{radar.map((signal) => <li key={signal.id}>
        <a href={p10Url(account.company, "plano") + "#analises-radar"}>{signal.title}<small>{signal.source || "Radar"} · {dateLabel(signal.date)}</small></a>
      </li>)}</ul>
    </P10Panel>}
    {newPlan && <PlanEditor account={account} data={data} p10={p10} {...newPlan} refresh={refresh} close={() => setNewPlan(undefined)} />}
    {suggestionEdit && <SuggestionEditor {...suggestionEdit} refresh={refresh} close={() => setSuggestionEdit(undefined)} />}
    {review && <Dialog title={`Definir ${selected} como foco`} icon={Target} close={() => setReview(false)} busy={busy} drawer>
      <form className="p10-form" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        try {
          await commitP10({ command: crypto.randomUUID(), id: account.company, company: account.company, revision: focus?.revision || 0, kind: "focus", data: { stage: selected, reason } });
          setReason(""); setReview(false); refresh();
        } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
      }}>
        <label>Motivo da mudança<input value={reason} required maxLength={240} onChange={(e) => setReason(e.target.value)} /></label>
        {error && <p className="crm-error" role="alert">{error}</p>}
        <footer className="p10-form-footer"><button type="button" className="crm-secondary" onClick={() => setReview(false)}>Cancelar</button><button className="crm-primary" disabled={busy}>Confirmar foco</button></footer>
      </form>
    </Dialog>}
  </section>;
}
