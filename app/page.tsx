"use client";

import { useEffect, useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, ClipboardList, Handshake, Layers, LayoutGrid, Target, UserRound } from "lucide-react";
import { monday } from "./carteira/model";
import { dateLabel, money, offsetDay, today } from "./crm/model";
import { workspaceError, writeWorkspace } from "./workspace/http";
import { useWorkspaceQuery } from "./workspace/use-query";
import { CaptureButton } from "./workspace/capture";
import { WorkspaceShell } from "./workspace/shell";
import { commitmentAction, defaultReturnGoal, type Commitment, type Overview } from "./workspace/overview-model";
import "./crm/workspace.css";
import "./workspace/operation.css";

const pad = (value: number) => String(value).padStart(2, "0");
const periods = [[0, "Esta semana"], [1, "Próxima semana"], [-1, "Semana passada"], [-2, "Há 2 semanas"], [-3, "Há 3 semanas"]] as const;
const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "UTC" });
const weekLabel = (start: string) => {
  const end = offsetDay(start, 6);
  const label = (date: string) => shortDate.format(new Date(date + "T12:00:00Z"));
  return (start.slice(0, 7) === end.slice(0, 7) ? Number(start.slice(-2)) : label(start)) + " – " + label(end);
};

function AgendaRows({ items, day }: { items: Commitment[]; day: string }) {
  return items.length ? <ul className="operation-list">{items.map((item) =>
    <li key={item.kind + item.id}><a href={item.href}>
      <div><b>{item.date === day ? "Hoje, " : item.date === offsetDay(day, 1) ? "Amanhã, " : ""}{dateLabel(item.date)}</b></div>
      <div><b>{item.title}</b><span>{item.summary}</span></div>
      <ArrowRight size={16} aria-hidden="true" />
    </a></li>
  )}</ul> : <p className="operation-empty">Nenhum compromisso neste período. <a href="/crm?acao=nova">Planejar um retorno</a></p>;
}

export default function Home() {
  const [offset, setOffset] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const week = offsetDay(monday(today()), offset * 7);
  const { data, previous, error, loading, refresh } = useWorkspaceQuery<Overview>(
    "/api/visao-geral?" + new URLSearchParams({ semana: week }), "Não foi possível carregar a operação.",
  );
  useEffect(() => {
    function redirectRadar() {
      const legacy = window.location;
      if (legacy.pathname !== "/") return false;
      const query = new URLSearchParams(legacy.search);
      if (!/^#(overview|radar|weekly|compare|tests|insights|history)$/.test(legacy.hash) && !query.has("analise") && !query.has("insight")) return false;
      legacy.replace("/radar" + legacy.search + legacy.hash);
      return true;
    }
    if (redirectRadar()) return;
    window.addEventListener("hashchange", redirectRadar);
    document.title = "Hoje · HUB EBA";
    return () => window.removeEventListener("hashchange", redirectRadar);
  }, []);
  const selected = data;
  const returnGoal = selected?.goal ?? defaultReturnGoal;
  const percent = selected ? Math.round(selected.returns * 100 / returnGoal) : 0;
  const limit = Math.min(100, percent);
  const agenda = selected?.commitments || [];
  const upcoming = selected ? agenda.filter((item) => offset < 0 || item.date >= selected.today) : [];
  const [goalSaving, setGoalSaving] = useState(false);
  const [goalError, setGoalError] = useState("");
  const [goalNotice, setGoalNotice] = useState("");
  async function saveGoal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (goalSaving || loading) return;
    const form = event.currentTarget;
    setGoalSaving(true);
    setGoalError("");
    setGoalNotice("");
    try {
      const target = Number(new FormData(form).get("target"));
      await writeWorkspace("/api/visao-geral", { week, target }, "Não foi possível salvar a meta.", "PUT");
      setGoalNotice("Meta da semana salva.");
      refresh();
      form.closest("details")?.removeAttribute("open");
    } catch (problem) {
      setGoalError(workspaceError(problem, "Não foi possível salvar a meta.").message);
    } finally { setGoalSaving(false); }
  }
  return <WorkspaceShell current="/" canTrash={previous?.canTrash} name={previous?.name}>
    <div className="hub-today-heading">
      <h1>Hoje</h1>
      {selected && <time dateTime={selected.today}><CalendarDays size={17} aria-hidden="true" />{dateLabel(selected.today)}</time>}
    </div>
    <section className="operation-hero" aria-labelledby="hub-today-hero">
      <div className="operation-hero-content">
        <h2 id="hub-today-hero">Seu segundo cérebro</h2>
        <p>Organize o que importa e acompanhe o trabalho do dia.</p>
        <CaptureButton label="Capturar algo" />
      </div>
      <Layers className="hub-hero-icon" aria-hidden="true" strokeWidth={0.75} />
    </section>
    <nav className="hub-shortcuts" aria-label="Atalhos rápidos">
      <div><LayoutGrid size={20} aria-hidden="true" /><b>Atalhos rápidos</b></div>
      <a href="/crm?acao=nova"><Handshake size={21} aria-hidden="true" />Nova oportunidade</a>
      <a href="/carteira?vista=contas"><UserRound size={21} aria-hidden="true" />Abrir carteira</a>
      <a href="/execucao"><ClipboardList size={21} aria-hidden="true" />Abrir execução</a>
      <a href="/conteudo?vista=biblioteca"><BookOpen size={21} aria-hidden="true" />Abrir biblioteca</a>
    </nav>
    <section className="operation-pulse" aria-labelledby="pulse-title" aria-busy={loading}>
      <header>
        <div><h2 id="pulse-title">Pulso da semana</h2><span>{weekLabel(week)}</span></div>
        <label><CalendarDays size={16} aria-hidden="true" /><select aria-label="Semana de referência" value={offset} onChange={(event) => { setGoalError(""); setGoalNotice(""); setExpanded(false); setOffset(Number(event.target.value)); }}>
          {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </header>
      {error && <p className="crm-error" role="alert">{error.message} {error.status === 401 ? <a href="/signin-with-chatgpt?return_to=%2F">Entrar</a> :
        <button type="button" onClick={refresh}>Tentar novamente</button>}</p>}
      {goalNotice && <p role="status">{goalNotice}</p>}
      {loading && <p className="sr-only" role="status">Carregando indicadores da semana…</p>}
      <div className="operation-metrics">
        <div><span><UserRound size={17} />Clientes ativos</span><strong className="operation-accent">{previous ? pad(previous.clients) : "—"}</strong><small>Carteira atual</small></div>
        <div><span><CalendarDays size={17} />Compromissos da semana</span><strong>{selected ? pad(agenda.length) : "—"}</strong><small>{selected ? agenda.filter((item) => item.date === selected.today).length + " hoje" : "Na semana"}</small></div>
        <div><span><Layers size={17} />Receita recorrente</span><strong className="operation-currency">{previous ? money(previous.monthly) : "—"}</strong><small>Carteira atual · mensalidades</small></div>
        <div><span><Target size={17} />Meta de retornos</span><div className="operation-goal"><strong>{selected ? pad(selected.returns) : "—"}<small>/{pad(returnGoal)}</small></strong><b>{selected ? percent + "%" : "—"}</b></div><progress aria-label="Progresso da meta de retornos" max={100} value={limit} />
          {selected && <details key={week}><summary>Ajustar minha meta</summary><form onSubmit={saveGoal}>
            <label>Retornos nesta semana <input name="target" type="number" min={1} max={999} key={selected.goal} defaultValue={selected.goal} required /></label>
            <button className="crm-secondary" disabled={goalSaving || loading}>{goalSaving ? "Salvando…" : "Salvar"}</button>
            {goalError && <p role="alert">{goalError}</p>}
          </form></details>}
        </div>
      </div>
    </section>
    <div className="operation-columns">
      <section aria-labelledby="priorities-title">
        <h2 id="priorities-title"><span className="operation-heading-icon"><Target size={20} /></span>Prioridades de hoje</h2>
        {selected?.recommendation && <div className="operation-next">
          <small>Próxima melhor ação</small><b>{selected.recommendation.item.title}</b>
          <p>{selected.recommendation.item.summary}</p><p>{selected.recommendation.reason}</p>
          <a className="crm-primary" href={selected.recommendation.item.href}>{commitmentAction[selected.recommendation.item.kind]}</a>
        </div>}
        {selected ? selected.priorities.length ? <ul className="operation-list operation-priorities">{selected.priorities.map((item) => <li key={item.kind + item.id}>
          <b>{item.title}</b><span>{item.summary}<br />{item.urgency} · Impacto {item.impact.toLowerCase()}</span><a href={item.href} className={item.kind === "return" ? "crm-primary" : "crm-secondary"}>{commitmentAction[item.kind]}</a>
        </li>)}</ul> : <p className="operation-empty">Nenhuma prioridade para hoje. <a href="/crm?vista=funil">Revisar o funil</a></p> : !error && <p className="operation-empty">Carregando prioridades…</p>}
        <a className="operation-action radar-entry" href="/radar/fontes">Últimos sinais do Radar <ArrowRight size={17} /></a>
      </section>
      <section className="operation-agenda" id="agenda" aria-labelledby="agenda-title">
        <h2 id="agenda-title"><CalendarDays size={22} /> {expanded ? "Agenda da semana" : "Próximos compromissos"}</h2>
        {selected ? <AgendaRows items={expanded ? agenda : upcoming.slice(0, 3)} day={selected.today} /> : !error && <p className="operation-empty">Carregando agenda…</p>}
        {!expanded && selected && <button className="operation-action" onClick={() => setExpanded(true)}>Ver agenda <ArrowRight size={17} /></button>}
        {expanded && <button className="operation-action" onClick={() => setExpanded(false)}>Ver próximos <ArrowRight size={17} /></button>}
      </section>
    </div>
  </WorkspaceShell>;
}
