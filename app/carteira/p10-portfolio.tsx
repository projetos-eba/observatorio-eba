"use client";

import { useState, type ReactNode } from "react";
import { Activity, ArrowRight, CalendarDays, Check, ChevronRight, CircleCheck, Crosshair, Flag, FolderOpen, Gauge, Gavel, LayoutGrid, Layers3, MousePointer2, Plus, Rocket, Target, TrendingUp, UsersRound, Zap } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { businessDay, normalize } from "../crm/model";
import { dateLabel, displayRate, metricLabel, offsetDay, pico, profileFor, reading, templates, today, type Account, type Portfolio, type Stage } from "./model";
import type { Modal } from "./forms";
import { accountUrl, nameOf } from "./views";
import { p10Url, stages, type P10Data } from "./p10-model";

export const stageIcons = [Target, Rocket, MousePointer2, TrendingUp];
export const stageCards = pico.map((value, index) => ({ value, label: value, icon: stageIcons[index], description: stages[value] }));

export function P10Panel({ children, title, icon: Icon, className = "" }: { children: ReactNode; title: string; icon: typeof Target; className?: string }) {
  return <section className={"p10-panel " + className}><h2><Icon size={20} aria-hidden="true" /> {title}</h2>{children}</section>;
}

export function Stages({ active, selected, select, detail = false }: { active?: Stage; selected?: Stage; select?: (stage: Stage) => void; detail?: boolean }) {
  return <ol className={"p10-stage-track" + (detail ? " p10-stage-detail" : "")}>
    {stageCards.map(({ value, icon: Icon, description }) => {
      const content = <><span><Icon size={20} />{detail && <b>{value[0]}</b>}</span><strong>{value}</strong>{detail && <small>{description}</small>}</>;
      return <li key={value} data-active={value === active} data-selected={value === selected}>
        {select ? <button type="button" onClick={() => select(value)} aria-pressed={value === selected}
          aria-current={value === active ? "step" : undefined}>{content}</button> :
          <span aria-current={value === active ? "step" : undefined}>{content}</span>}
      </li>;
    })}
  </ol>;
}

export function Stats({ items }: { items: { label: string; value: string | number; icon: typeof Target }[] }) {
  return <div className="p10-stats">{items.map(({ label, value, icon: Icon }) => <div key={label} className="p10-panel">
    <span className="p10-icon"><Icon size={20} /></span><div><strong>{value}</strong><span>{label}</span></div>
  </div>)}</div>;
}

function latestReading(data: Portfolio, account: Account) {
  const profile = profileFor(data, account.company);
  const measurement = data.measurements.find((m) => m.company === account.company &&
    !data.measurements.some((other) => other.company === m.company && other.week > m.week));
  return { profile, measurement, rate: profile && reading(measurement, profile.metric) };
}

function accountCondition(data: Portfolio, account: Account) {
  const { profile, rate } = latestReading(data, account);
  if (!profile) return "Configuração pendente";
  if (data.decisions.some((d) => d.company === account.company && d.status === "Aberta" && d.due && d.due < today())) return "Revisão vencida";
  if (rate?.rate == null) return "Sem medição";
  return rate.rate >= profile.target ? "Na meta" : "Abaixo da meta";
}

export function PortfolioStats({ data }: { data: Portfolio }) {
  const measured = data.accounts.filter((a) => latestReading(data, a).rate?.rate != null);
  const onTarget = measured.filter((a) => accountCondition(data, a) === "Na meta").length;
  return <Stats items={[
    { label: "Clientes na carteira", value: data.accounts.length, icon: UsersRound },
    { label: "Em Impulsionar", value: data.profiles.filter((p) => p.stage === "Impulsionar").length, icon: Rocket },
    { label: "Configurações pendentes", value: data.accounts.filter((a) => !profileFor(data, a.company)).length, icon: Layers3 },
    { label: "Na meta entre contas medidas", value: measured.length ? displayRate(onTarget * 100 / measured.length) : "Sem dados", icon: Gauge },
  ]} />;
}
export const conditions = ["Configuração pendente", "Revisão vencida", "Sem medição", "Na meta", "Abaixo da meta"];

const firstSteps = [
  ["Cadastrar cliente", "Inclua a empresa, o nicho e a pessoa responsável."],
  ["Configurar o contexto inicial", "Registre o serviço e descreva a situação atual da conta."],
  ["Definir a etapa PICO", "Escolha o foco, o indicador e a meta da parceria."],
  ["Criar o primeiro plano", "Organize as ações do ciclo com responsáveis e prazos."],
] as const;

const accountHighlights = [
  { title: "Cards dos clientes", description: "Visão rápida de cada conta e dos serviços contratados.", icon: LayoutGrid },
  { title: "Status e etapa PICO", description: "Foco atual e evolução das metas de cada cliente.", icon: Activity },
  { title: "Próximos passos", description: "Ações, entregas e revisões previstas.", icon: CalendarDays },
  { title: "Decisões", description: "Definições estratégicas, evidências e responsáveis.", icon: CircleCheck },
];

function EmptyClientPortfolio({ resume, register }: { resume: boolean; register: () => void }) {
  return <div className="p10-empty">
    <AccentSurface tone="quiet" className="p10-empty-main" aria-labelledby="p10-empty-title">
      <span className="p10-empty-art" aria-hidden="true" />
      <h2 id="p10-empty-title">Nenhum cliente cadastrado ainda</h2>
      <p>Comece a construir sua carteira e centralize clientes, projetos e o acompanhamento estratégico de cada conta.</p>
      <div className="p10-actions">
        <button type="button" className="crm-primary" onClick={register}><Plus size={21} aria-hidden="true" />
          {resume ? "Continuar cadastro" : "Cadastrar primeiro cliente"}
        </button>
        <a href="/crm?vista=funil" className="crm-secondary"><ArrowRight size={17} aria-hidden="true" /> Abrir funil comercial</a>
      </div>
    </AccentSurface>
    <div className="p10-columns p10-empty-guide">
      <P10Panel title="Comece em 4 passos" icon={Rocket}>
        <ol className="p10-empty-steps">
          {firstSteps.map(([title, description]) => <li key={title}><b>{title}</b><p>{description}</p></li>)}
        </ol>
      </P10Panel>
      <P10Panel title="O que vai aparecer aqui?" icon={Layers3}>
        <ul className="p10-empty-highlights">
          {accountHighlights.map(({ title, description, icon: Icon }) => <li key={title}>
            <span className="p10-icon" aria-hidden="true"><Icon size={20} /></span>
            <div><b>{title}</b><p>{description}</p></div>
          </li>)}
        </ul>
      </P10Panel>
    </div>
  </div>;
}

export function ClientPortfolio({ accounts, data, p10, status, onboarding }: {
  accounts: Account[]; data: Portfolio; p10?: P10Data; status: string; onboarding: (account?: Account) => void;
}) {
  const [selected, setSelected] = useState("");
  const rows = accounts.filter((a) => !status || status === accountCondition(data, a));
  const resumes = p10?.records.onboarding.filter((r) => !r.data.complete && !r.company) || [];
  const account = rows.find((a) => a.company === selected) || rows[0];
  if (!data.accounts.length) return <EmptyClientPortfolio resume={resumes.length > 0} register={() => onboarding()} />;
  if (!account) return <p className="p10-panel operation-empty">Nenhum cliente atende aos filtros selecionados.</p>;
  const { profile, rate, measurement } = latestReading(data, account);
  const config = p10?.records.onboarding.find((r) => r.company === account.company)?.data;
  const next = data.decisions.filter((d) => d.company === account.company && d.status === "Aberta" && d.due)
    .sort((a, b) => a.due.localeCompare(b.due));
  const commitments = p10?.records.minute.filter((r) => r.company === account.company)
    .flatMap((r) => r.data.actions.filter((a) => a.due && !a.done && a.taskStatus !== "Concluída").map((a) => ({ ...a, minute: r.id })))
    .sort((a, b) => a.due.localeCompare(b.due)) || [];
  return <div className="p10-portfolio-columns">
    <P10Panel title={`Portfólio de clientes (${rows.length})`} icon={UsersRound} className="p10-client-list">
      {rows.map((row) => {
        const p = profileFor(data, row.company);
        const badge = accountCondition(data, row);
        return <div className="p10-client-row" key={row.company} data-selected={row === account}>
          <button className="p10-desktop-only" type="button" onClick={() => setSelected(row.company)} aria-pressed={row === account}>
            <span className="p10-icon"><UsersRound size={18} /></span><span><b>{row.name}</b><small>{p10?.records.onboarding.find((r) => r.company === row.company)?.data.service || row.contracts[0]?.scope || (p ? templates[p.niche].name : "Configuração inicial")}</small></span>
            <span className="p10-badge" data-status={badge}>{badge}</span><ChevronRight size={16} />
          </button>
          <a className="p10-mobile-only" href={accountUrl(row.company)}>
            <span className="p10-icon"><UsersRound size={18} /></span><span><b>{row.name}</b><small>{badge}</small></span><ChevronRight size={16} />
          </a>
        </div>;
      })}
    </P10Panel>
    <P10Panel title={account.name} icon={FolderOpen} className="p10-desktop-only p10-client-summary">
      <p>{config?.service || account.contracts[0]?.scope || "Serviço a configurar"} · {nameOf(data, profile?.owner || account.contracts[0]?.lead || "")}</p>
      <h3>Jornada PICO</h3><Stages active={profile?.stage} />
      {profile && <div className="p10-metric-line">
        <div><small>{metricLabel(profile.niche, profile.metric)}</small><strong>{rate?.rate == null ? "Sem medição" : displayRate(rate.rate)}</strong>
          {measurement && <span>{dateLabel(measurement.week)} · v{measurement.version}</span>}</div>
        <div><small>Meta da conta</small><strong>{displayRate(profile.target)}</strong><span>{stages[profile.stage]}</span></div>
      </div>}
      <h3>Próximos compromissos</h3>
      {commitments.length || next.length ? <ul className="p10-rows">
        {commitments.slice(0, 3).map((a) => <li key={a.id}><a href={`/carteira?vista=atas&ata=${a.minute}`}><CalendarDays size={16} />{a.title}<small>{dateLabel(a.due)}</small></a></li>)}
        {next.slice(0, Math.max(0, 3 - commitments.length)).map((d) => <li key={d.id}><a href={accountUrl(account.company) + "#decisao-" + d.id}><Gavel size={16} />{d.title || d.step}<small>{dateLabel(d.due)}</small></a></li>)}
      </ul> : <p className="operation-empty">Nenhum compromisso com data nesta conta.</p>}
      <div className="p10-actions">{!config?.complete && <button className="crm-primary" onClick={() => onboarding(account)}>Configurar cliente <ArrowRight size={16} /></button>}
        <a className={config?.complete ? "crm-primary" : "crm-secondary"} href={accountUrl(account.company)}>Abrir ficha <ArrowRight size={16} /></a>
        {profile && <a className="crm-secondary" href={p10Url(account.company, "crescimento")}>Abrir plano</a>}</div>
    </P10Panel>
  </div>;
}

export function DecisionBoard({ data, companies, show }: { data: Portfolio; companies: string[]; show: (modal: Modal) => void }) {
  const [closed, setClosed] = useState(false);
  const [priority, setPriority] = useState("");
  const [scope, setScope] = useState("");
  const [query, setQuery] = useState("");
  const all = data.decisions.filter((d) => companies.includes(d.company));
  const pending = all.filter((d) => d.status === "Aberta");
  const completed = all.filter((d) => d.status === "Encerrada");
  const recent = completed.filter((d) => businessDay(new Date(d.at)) >= offsetDay(today(), -30));
  const withDue = recent.filter((d) => d.deadline || d.due);
  const onTime = withDue.filter((d) => businessDay(new Date(d.at)) <= (d.deadline || d.due)).length;
  const rows = (closed ? completed : pending).filter((d) => (!priority || d.priority === priority) &&
    normalize([d.title, d.reason, d.step, d.impact].filter(Boolean).join(" ")).includes(normalize(query)) &&
    (!scope || (scope === "medicao" ? d.measurement : scope === "radar" ? d.radarId : !d.measurement && !d.radarId)));
  const eligible = data.accounts.filter((a) => profileFor(data, a.company));
  const [company, setCompany] = useState("");
  const account = eligible.find((a) => a.company === company) ?? eligible[0];
  return <section className="p10-decision-board">
    <Stats items={[
      { label: "Pendentes", value: pending.length, icon: CalendarDays }, { label: "Concluídas nos últimos 30 dias", value: recent.length, icon: CircleCheck },
      { label: "Prioridade alta", value: pending.filter((d) => d.priority === "Alta").length, icon: Zap },
      { label: "Concluídas no prazo (30 dias)", value: withDue.length ? displayRate(onTime * 100 / withDue.length) : "Sem dados", icon: Crosshair },
    ]} />
    <div className="p10-board-controls">
      <div className="p10-switch" aria-label="Status das decisões">
        <button type="button" aria-pressed={!closed} onClick={() => setClosed(false)}>Pendentes ({pending.length})</button>
        <button type="button" aria-pressed={closed} onClick={() => setClosed(true)}>Concluídas ({completed.length})</button>
      </div>
      <label>Buscar decisão<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Título ou palavra-chave" /></label>
      <label>Contexto<select value={scope} onChange={(e) => setScope(e.target.value)}><option value="">Todos</option><option value="medicao">Medição</option><option value="radar">Radar</option><option value="manual">Registro direto</option></select></label>
      <label>Prioridade<select value={priority} onChange={(e) => setPriority(e.target.value)}><option value="">Todas</option><option>Alta</option><option>Média</option><option>Baixa</option></select></label>
      <label>Cliente da nova decisão<select value={account?.company || ""} onChange={(e) => setCompany(e.target.value)}><option value="" disabled>Selecione</option>{eligible.map((a) => <option value={a.company} key={a.company}>{a.name}</option>)}</select></label>
      <button type="button" className="crm-primary" disabled={!account} onClick={() => account && show({ kind: "decision", account })}>Registrar decisão</button>
    </div>
    <P10Panel title={closed ? "Decisões concluídas" : "Decisões pendentes"} icon={closed ? Check : Flag}>
      {rows.length ? <div className="p10-decision-table" role="list">
        {[...rows].sort((a, b) => closed ? b.at.localeCompare(a.at) : (a.due || "9999").localeCompare(b.due || "9999")).map((d) => <div className="p10-decision-line" role="listitem" key={d.id}>
          <a href={accountUrl(d.company) + "#decisao-" + d.id}><b>{d.title || d.reason}</b><small>{d.stage} · {data.accounts.find((a) => a.company === d.company)?.name}</small></a>
          <span className="p10-badge" data-status={d.priority}>{d.priority || "Sem prioridade"}</span><span>{nameOf(data, d.owner)}</span>
          <span>{closed ? dateLabel(businessDay(new Date(d.at))) : d.due ? dateLabel(d.due) : "Sem revisão"}</span>
          {!closed && <button className="crm-secondary" type="button" onClick={() => show({ kind: "review", decision: d })}>Revisar</button>}
        </div>)}
      </div> : <p className="operation-empty">Nenhuma decisão nesta seleção.</p>}
    </P10Panel>
  </section>;
}
