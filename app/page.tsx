"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight, BookOpen, CalendarDays, Check, CircleCheck, ClipboardList, FileText,
  FolderOpen, GraduationCap, Handshake, LayoutGrid, Target, UsersRound, Video, type LucideIcon,
} from "lucide-react";
import { monday } from "./carteira/model";
import { dateLabel, money, offsetDay, today } from "./crm/model";
import { workspaceError, writeWorkspace } from "./workspace/http";
import { useWorkspaceQuery } from "./workspace/use-query";
import { taskCapturedEvent } from "./workspace/capture";
import { WorkspaceShell } from "./workspace/shell";
import { defaultReturnGoal, type Overview } from "./workspace/overview-model";
import "./crm/workspace.css";
import "./workspace/operation.css";
import "./workspace/today.css";

const periods = [[0, "Esta semana"], [1, "Próxima semana"], [-1, "Semana passada"], [-2, "Há 2 semanas"], [-3, "Há 3 semanas"]] as const;
const calendarDate = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const shortcuts = [
  { icon: Handshake, label: "Nova oportunidade", href: "/crm?acao=nova" },
  { icon: ClipboardList, label: "Abrir execução", href: "/execucao" },
  { icon: UsersRound, label: "Abrir carteira", href: "/carteira?vista=contas" },
  { icon: Video, label: "Abrir conteúdo", href: "/conteudo" },
  { icon: BookOpen, label: "Abrir biblioteca", href: "/conteudo?vista=biblioteca" },
];

function Panel({ id, title, description, icon: Icon, action, children }: {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  return <section className="today-panel" id={id} aria-labelledby={id + "-title"}>
    <header>
      <Icon className="today-panel-icon" size={30} strokeWidth={1.9} aria-hidden="true" />
      <div><h2 id={id + "-title"}>{title}</h2><p>{description}</p></div>
      {action}
    </header>
    {children}
  </section>;
}

function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className="today-panel-link" href={href}>{children}<ArrowRight size={15} aria-hidden="true" /></a>;
}

function OverviewPanels({ overview, loading }: { overview?: Overview; loading: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const empty = (message: string) => <p className="today-panel-empty">{loading ? "Carregando…" : overview ? message : "Aguardando dados do workspace."}</p>;
  const upcoming = overview?.commitments.filter((item) => item.date >= overview.today) ?? [];
  return <div className="today-panels" aria-busy={loading}>
    <div className="today-panel-row today-panel-row-priority">
      <Panel id="prioridades" icon={Target} title="Prioridades do dia" description="O que pede sua atenção primeiro.">
        {overview?.priorities.length ? <ol className="today-rows today-priorities">{overview.priorities.slice(0, 3).map((item, index) =>
          <li key={item.kind + item.id}><a href={item.href} title={index === 0 ? overview.recommendation?.reason : undefined}>
            <span className="today-rank" aria-hidden="true">{index + 1}</span>
            <span className="today-row-copy"><b>{item.summary}</b><small>{item.title}{item.urgency && " · " + item.urgency}</small></span>
            <ArrowRight size={15} aria-hidden="true" />
          </a></li>)}</ol> : empty("Nenhuma prioridade registrada para hoje.")}
      </Panel>
      <Panel id="trabalho-hoje" icon={CircleCheck} title="Seu trabalho hoje" description="Tarefas da sua fila com prazos e status."
        action={<PanelLink href="/execucao">Ver tudo</PanelLink>}>
        {overview?.work.length ? <ul className="today-rows today-tasks">{overview.work.map((task) =>
          <li key={task.id}><a href={"/execucao?" + new URLSearchParams({ cliente: task.company })} data-done={task.status === "Concluída"}>
            {task.status === "Concluída" ? <Check className="today-task-status" size={17} aria-hidden="true" /> : <span className="today-task-status" aria-hidden="true" />}
            <b>{task.title}</b>
            <span className="today-chip" data-overdue={task.status !== "Concluída" && task.due < overview.today}>{task.status === "Concluída" ? "Concluída" : task.due < overview.today ? "Atrasada" : "Hoje"}</span>
          </a></li>)}</ul> : empty("Nenhuma tarefa prevista para hoje na sua fila.")}
      </Panel>
    </div>
    <div className="today-panel-row">
      <Panel id="conteudos-recentes" icon={FileText} title="Conteúdos recentes" description="Últimas peças do seu workspace."
        action={<PanelLink href="/conteudo?vista=editorial">Ver todos</PanelLink>}>
        {overview?.editorial.length ? <ul className="today-rows">{overview.editorial.map((piece) =>
          <li key={piece.brand + piece.id}><a href={"/conteudo?" + new URLSearchParams({ marca: piece.brand, vista: "editorial", id: piece.id })}>
            <FileText size={17} aria-hidden="true" /><b>{piece.title}</b><small>{piece.status}</small>
          </a></li>)}</ul> : empty("As peças recentes vão aparecer aqui.")}
      </Panel>
      <Panel id="estudos" icon={GraduationCap} title="Continue estudando" description="Um material da sua Biblioteca Criativa."
        action={<PanelLink href="/conteudo?vista=biblioteca">Ver biblioteca</PanelLink>}>
        {overview?.study ? <a className="today-study" href={"/conteudo?" + new URLSearchParams({ marca: overview.study.brand, vista: "biblioteca", id: overview.study.id })}>
          <span className="today-study-cover"><BookOpen size={26} aria-hidden="true" /></span>
          <span className="today-row-copy"><b>{overview.study.title}</b><small>{overview.study.kind}</small></span>
          <span className="today-study-action">Abrir <ArrowRight size={14} aria-hidden="true" /></span>
        </a> : empty("Abra a biblioteca para encontrar materiais de estudo.")}
      </Panel>
    </div>
    <div className="today-panel-row">
      <Panel id="clientes-ativos" icon={FolderOpen} title="Clientes ativos" description="Andamento das tarefas por cliente."
        action={<PanelLink href="/carteira?vista=contas">Ver carteira</PanelLink>}>
        {overview?.activeClients.length ? <ul className="today-clients">{overview.activeClients.map((client) => {
          const percent = client.total ? Math.round(100 * client.completed / client.total) : null;
          return <li key={client.id}><a href={"/carteira?" + new URLSearchParams({ vista: "contas", conta: client.id })}>
            <span className="today-client-icon"><FolderOpen size={20} aria-hidden="true" /></span>
            <span className="today-row-copy"><b>{client.name}</b>{percent === null ? <small>Sem tarefas vinculadas</small> :
              <progress max={client.total} value={client.completed} aria-label={client.completed + " de " + client.total + " tarefas concluídas"} />}</span>
            {percent !== null && <small>{percent}%</small>}
          </a></li>;
        })}</ul> : empty("Nenhum cliente ativo na sua carteira.")}
      </Panel>
      <Panel id="agenda" icon={CalendarDays} title="Próximos compromissos" description="Agenda dos próximos dias."
        action={upcoming.length > 3 ? <button type="button" className="today-panel-link" aria-expanded={expanded} aria-controls="today-agenda-items" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Ver menos" : "Ver semana"}<ArrowRight size={15} aria-hidden="true" />
        </button> : <PanelLink href="/carteira">Abrir agenda</PanelLink>}>
        {upcoming.length ? <ul className="today-rows" id="today-agenda-items">{upcoming.slice(0, expanded ? undefined : 3).map((item) =>
          <li key={item.kind + item.id}><a href={item.href}><CalendarDays size={17} aria-hidden="true" />
            <span className="today-row-copy"><b>{item.summary}</b><small>{item.title}</small></span>
            <time className="today-chip" dateTime={item.date}>{item.date === overview?.today ? "Hoje" : dateLabel(item.date)}</time>
          </a></li>)}</ul> : empty("Nenhum compromisso nos próximos dias desta semana.")}
      </Panel>
    </div>
  </div>;
}

function WeeklyPulse({ initial }: { initial?: Overview }) {
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState({ saving: false, error: "", notice: "" });
  const week = offsetDay(monday(initial?.today ?? today()), offset * 7);
  const { data, loading, error, refresh } = useWorkspaceQuery<Overview>(
    open ? "/api/visao-geral?" + new URLSearchParams({ semana: week }) : "", "Não foi possível carregar a semana.",
  );
  const selected = data ?? (offset === 0 ? initial : undefined);
  const goal = selected?.goal ?? defaultReturnGoal;
  const percent = selected ? Math.round(100 * selected.returns / goal) : 0;
  async function saveGoal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status.saving || loading) return;
    const form = event.currentTarget;
    setStatus({ saving: true, error: "", notice: "" });
    try {
      await writeWorkspace("/api/visao-geral", { week, target: Number(new FormData(form).get("target")) }, "Não foi possível salvar a meta.", "PUT");
      setStatus({ saving: false, error: "", notice: "Meta da semana salva." });
      refresh();
    } catch (problem) {
      setStatus({ saving: false, error: workspaceError(problem, "Não foi possível salvar a meta.").message, notice: "" });
    }
  }
  return <details className="today-week" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><CalendarDays size={18} aria-hidden="true" />Pulso da semana</summary>
    <div className="today-week-body" aria-busy={loading}>
      <label>Semana de referência <select value={offset} onChange={(event) => { setOffset(Number(event.target.value)); setStatus({ saving: false, error: "", notice: "" }); }} disabled={status.saving}>
        {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {loading && <p role="status">Carregando indicadores…</p>}
      {error && <p className="crm-error" role="alert">{error.message} <button type="button" onClick={refresh}>Tentar novamente</button></p>}
      {!error && selected && <>
        <dl>
          <div><dt>Clientes ativos</dt><dd>{selected.clients}</dd></div>
          <div><dt>Compromissos na semana</dt><dd>{selected.commitments.length}</dd></div>
          <div><dt>Receita recorrente</dt><dd>{money(selected.monthly)}</dd></div>
          <div><dt>Meta de retornos</dt><dd>{selected.returns} / {goal} ({percent}%)</dd></div>
        </dl>
        <form onSubmit={saveGoal}>
          <label>Ajustar meta de retornos <input key={week + goal} name="target" type="number" min={1} max={999} defaultValue={goal} required /></label>
          <button className="crm-secondary" disabled={status.saving || loading}>{status.saving ? "Salvando…" : "Salvar meta"}</button>
        </form>
      </>}
      {status.error && <p role="alert">{status.error}</p>}
      {status.notice && <p role="status">{status.notice}</p>}
    </div>
  </details>;
}

export default function Home() {
  const { data, previous, error, loading, refresh } = useWorkspaceQuery<Overview>(
    "/api/visao-geral", "Não foi possível carregar a operação.",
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
  useEffect(() => {
    window.addEventListener(taskCapturedEvent, refresh);
    return () => window.removeEventListener(taskCapturedEvent, refresh);
  }, [refresh]);
  const overview = data ?? previous;
  return <WorkspaceShell current="/" canTrash={overview?.canTrash} name={overview?.name}>
    <div className="today-heading">
      <p>Meu espaço</p>
      <div><h1>Hoje</h1>
        {overview && <time dateTime={overview.today}><CalendarDays size={17} aria-hidden="true" />{calendarDate.format(new Date(overview.today + "T12:00:00Z"))}</time>}
      </div>
    </div>
    <section className="today-hero" aria-labelledby="hub-today-hero">
      <div><h2 id="hub-today-hero">Seu segundo cérebro</h2>
        <p>Capture, organize, conecte e coloque em ação o que importa, com menos esforço e mais foco.</p>
      </div>
    </section>
    <nav className="today-shortcuts" aria-label="Atalhos rápidos">
      <div><LayoutGrid size={21} aria-hidden="true" /><b>Atalhos rápidos</b></div>
      {shortcuts.map(({ icon: Icon, label, href }) => <a key={href} href={href}><Icon size={21} aria-hidden="true" />{label}</a>)}
    </nav>
    {error && <p className="crm-error" role="alert">{error.message} {error.status === 401 ? <a href="/signin-with-chatgpt?return_to=%2F">Entrar</a> :
      <button type="button" onClick={refresh}>Tentar novamente</button>}</p>}
    <OverviewPanels overview={overview} loading={loading} />
    {overview && <WeeklyPulse initial={overview} />}
  </WorkspaceShell>;
}
