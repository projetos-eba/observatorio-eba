"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  Activity, ArrowRight, BookOpen, CalendarDays, Check, CircleCheck, FileText,
  FolderOpen, GraduationCap, Inbox, Target, UsersRound, Wallet, type LucideIcon,
} from "lucide-react";
import { monday } from "./carteira/model";
import { dateLabel, money, offsetDay } from "./crm/model";
import { workspaceError, writeWorkspace } from "./workspace/http";
import { useWorkspaceQuery } from "./workspace/use-query";
import { AccentSurface } from "./workspace/accent-surface";
import { CaptureButton, taskCapturedEvent } from "./workspace/capture";
import { WorkspaceShell } from "./workspace/shell";
import { TodayShortcuts } from "./workspace/today-shortcuts";
import { notesApi, optionsApi } from "./meu-espaco/client";
import { noteHref, spaceChange, type NoteCard, type SpaceOptions } from "./meu-espaco/model";
import { ReturnChart, ReturnData } from "./workspace/return-chart";
import { defaultReturnGoal, type Overview } from "./workspace/overview-model";
import "./crm/workspace.css";
import "./workspace/operation.css";
import "./workspace/today.css";

const periods = [[0, "Esta semana"], [1, "Próxima semana"], [-1, "Semana passada"], [-2, "Há 2 semanas"], [-3, "Há 3 semanas"]] as const;
const pulseDates = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "UTC" });
const calendarDate = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function Panel({ id, title, description, icon: Icon, action, children }: {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  return <section className="today-panel" data-eba-surface="soft-light" id={id} aria-labelledby={id + "-title"}>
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

function EmptyPanel({ art, title, description, children }: {
  art: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return <div className="today-empty">
    <Image className="today-empty-art" src={`/hoje/estados-vazios/${art}.webp`} alt="" width={160} height={120} unoptimized />
    <div><b>{title}</b><p>{description}</p>{children}</div>
  </div>;
}

function OverviewPanels({ overview, loading }: { overview?: Overview; loading: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const empty = (content: ReactNode) => loading && !overview ? <div className="today-placeholder" aria-hidden="true" /> : content;
  const upcoming = overview?.commitments.filter((item) => item.date >= overview.today) ?? [];
  return <div className="today-panels" aria-busy={loading}>
    <div className="today-panel-row today-panel-row-priority">
      <Panel id="prioridades" icon={Target} title="Prioridades do dia" description="O que pede sua atenção primeiro.">
        {overview?.priorities.length ? <ol className="today-rows today-priorities">{overview.priorities.slice(0, 3).map((item, index) =>
          <li key={item.kind + item.id}><a href={item.href} title={index === 0 ? overview.recommendation?.reason : undefined}>
            <span className="today-rank" aria-hidden="true">{index + 1}</span>
            <span className="today-row-copy"><b>{item.summary}</b><small>{item.title}{item.urgency && " · " + item.urgency}</small></span>
            <ArrowRight size={15} aria-hidden="true" />
          </a></li>)}</ol> : empty(<EmptyPanel art="prioridades" title="Nenhuma prioridade para hoje." description="Os próximos retornos e revisões aparecem aqui quando estiverem no prazo.">
        <PanelLink href="/crm">Ver fila de retornos</PanelLink>
      </EmptyPanel>)}
      </Panel>
      <Panel id="trabalho-hoje" icon={CircleCheck} title="Seu trabalho hoje" description="Tarefas da sua fila com prazos e status."
        action={overview?.work.length ? <PanelLink href="/execucao">Ver tudo</PanelLink> : undefined}>
        {overview?.work.length ? <ul className="today-rows today-tasks">{overview.work.map((task) =>
          <li key={task.id}><a href={"/execucao?" + new URLSearchParams({ cliente: task.company })} data-done={task.status === "Concluída"}>
            {task.status === "Concluída" ? <Check className="today-task-status" size={17} aria-hidden="true" /> : <span className="today-task-status" aria-hidden="true" />}
            <b>{task.title}</b>
            <span className="today-chip" data-overdue={task.status !== "Concluída" && task.due < overview.today}>{task.status === "Concluída" ? "Concluída" : task.due < overview.today ? "Atrasada" : "Hoje"}</span>
          </a></li>)}</ul> : empty(<EmptyPanel art="trabalho" title="Nenhuma tarefa prevista para hoje." description="Capture o que precisa fazer e acompanhe em Execução.">
        <CaptureButton label="Adicionar tarefa" task />
      </EmptyPanel>)}
      </Panel>
    </div>
    <div className="today-panel-row">
      <Panel id="conteudos-recentes" icon={FileText} title="Conteúdos recentes" description="Últimas peças do seu workspace."
        action={overview?.editorial.length ? <PanelLink href="/conteudo?vista=editorial">Ver todos</PanelLink> : undefined}>
        {overview?.editorial.length ? <ul className="today-rows">{overview.editorial.map((piece) =>
          <li key={piece.brand + piece.id}><a href={"/conteudo?" + new URLSearchParams({ marca: piece.brand, vista: "editorial", id: piece.id })}>
            <FileText size={17} aria-hidden="true" /><b>{piece.title}</b><small>{piece.status}</small>
          </a></li>)}</ul> : empty(<EmptyPanel art="conteudo" title="Nenhuma peça recente." description="Abra o Hub de Conteúdo para planejar sua próxima peça.">
        <PanelLink href="/conteudo?vista=editorial">Abrir conteúdo</PanelLink>
      </EmptyPanel>)}
      </Panel>
      <Panel id="estudos" icon={GraduationCap} title="Continue estudando" description="Um material da sua Biblioteca Criativa."
        action={overview?.study && <PanelLink href="/conteudo?vista=biblioteca">Ver biblioteca</PanelLink>}>
        {overview?.study ? <a className="today-study" href={"/conteudo?" + new URLSearchParams({ marca: overview.study.brand, vista: "biblioteca", id: overview.study.id })}>
          <span className="today-study-cover"><BookOpen size={26} aria-hidden="true" /></span>
          <span className="today-row-copy"><b>{overview.study.title}</b><small>{overview.study.kind}</small></span>
          <span className="today-study-action">Abrir <ArrowRight size={14} aria-hidden="true" /></span>
        </a> : empty(<EmptyPanel art="estudos" title="Nenhum material sugerido." description="Explore referências e estudos na Biblioteca.">
        <PanelLink href="/conteudo?vista=biblioteca">Explorar biblioteca</PanelLink>
      </EmptyPanel>)}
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
        })}</ul> : empty(<EmptyPanel art="clientes" title="Nenhum cliente ativo na carteira." description="Os clientes ganhos no CRM aparecem aqui com o andamento das tarefas." />)}
      </Panel>
      <Panel id="agenda" icon={CalendarDays} title="Próximos compromissos" description="Agenda dos próximos dias."
        action={upcoming.length > 3 ? <button type="button" className="today-panel-link" aria-expanded={expanded} aria-controls="today-agenda-items" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Ver menos" : "Ver semana"}<ArrowRight size={15} aria-hidden="true" />
        </button> : <PanelLink href="/carteira">Abrir agenda</PanelLink>}>
        {upcoming.length ? <ul className="today-rows" id="today-agenda-items">{upcoming.slice(0, expanded ? undefined : 3).map((item) =>
          <li key={item.kind + item.id}><a href={item.href}><CalendarDays size={17} aria-hidden="true" />
            <span className="today-row-copy"><b>{item.summary}</b><small>{item.title}</small></span>
            <time className="today-chip" dateTime={item.date}>{item.date === overview?.today ? "Hoje" : dateLabel(item.date)}</time>
          </a></li>)}</ul> : empty(<EmptyPanel art="agenda" title="Nenhum compromisso nesta semana." description="Consulte a agenda para acompanhar os próximos retornos e entregas." />)}
      </Panel>
    </div>
  </div>;
}

function WeeklyPulse({ initial }: { initial: Overview }) {
  const [offset, setOffset] = useState(0);
  const [openEvents, setOpenEvents] = useState(false);
  const [status, setStatus] = useState({ saving: false, error: "", notice: "" });
  const week = offsetDay(monday(initial.today), offset * 7);
  const { data, loading, error, refresh } = useWorkspaceQuery<Overview>(
    openEvents ? "/api/visao-geral?" + new URLSearchParams({ semana: week }) : "", "Não foi possível carregar a semana.",
  );
  const selected = data ?? (offset === 0 ? initial : undefined);
  const goal = selected?.goal ?? defaultReturnGoal;
  const range = pulseDates.formatRange(new Date(week + "T12:00:00Z"), new Date(offsetDay(week, 6) + "T12:00:00Z"));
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
  return <AccentSurface className="today-pulse" variant="wave" aria-labelledby="today-pulse-title">
    <div className="today-pulse-grid" aria-busy={loading}>
      <div className="today-pulse-story">
        <header>
          <span className="today-pulse-icon"><Activity size={25} aria-hidden="true" /></span>
          <div><h2 id="today-pulse-title">Pulso da semana</h2><p>Retornos do CRM por dia · {range}</p></div>
        </header>
        {selected ? <ReturnChart days={selected.returnsByDay} today={initial.today} /> : <div className="today-placeholder" aria-hidden="true" />}
      </div>
      {selected ? <dl className="today-pulse-metrics">
        <div data-eba-surface="soft-light"><UsersRound size={20} aria-hidden="true" /><dt>Clientes ativos</dt><dd>{selected.clients}</dd></div>
        <div data-eba-surface="soft-light"><CalendarDays size={20} aria-hidden="true" /><dt>Compromissos na semana</dt><dd>{selected.commitments.length}</dd></div>
        <div data-eba-surface="soft-light"><Wallet size={20} aria-hidden="true" /><dt>Receita recorrente</dt><dd>{money(selected.monthly)}</dd></div>
        <div data-eba-surface="soft-light"><Target size={20} aria-hidden="true" /><dt>Meta de retornos</dt><dd>{selected.returns} / {goal}<small> · {percent}%</small></dd></div>
      </dl> : <div className="today-placeholder" aria-hidden="true" />}
    </div>
    <details className="today-week" onToggle={(event) => setOpenEvents(event.currentTarget.open || offset !== 0)}>
      <summary>Detalhes do Pulso</summary>
      <div className="today-week-body" aria-busy={loading}>
        <label>Semana de referência <select value={offset} onChange={(event) => { setOffset(Number(event.target.value)); setStatus({ saving: false, error: "", notice: "" }); }} disabled={status.saving}>
          {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {loading && <p role="status">Carregando indicadores…</p>}
        {error && <p className="today-error" role="alert">{error.message} <button type="button" className="crm-secondary" onClick={refresh}>Tentar novamente</button></p>}
        {!error && selected && <>
          <ReturnData days={selected.returnsByDay} today={initial.today} />
          <form onSubmit={saveGoal}>
            <label>Ajustar meta de retornos <input key={selected.week + goal} name="target" type="number" min={1} max={999} defaultValue={goal} required /></label>
            <button className="crm-secondary" disabled={status.saving || loading}>{status.saving ? "Salvando…" : "Salvar meta"}</button>
          </form>
        </>}
        {status.error && <p className="today-error" role="alert">{status.error}</p>}
        {status.notice && <p role="status">{status.notice}</p>}
      </div>
    </details>
  </AccentSurface>;
}

function PersonalSpace() {
  const options = useWorkspaceQuery<SpaceOptions>(optionsApi, "Caixa de entrada indisponível.");
  const notes = useWorkspaceQuery<{items:NoteCard[]}>(notesApi+"?recentes=1", "Anotações indisponíveis.");
  const {refresh:refreshOptions}=options;
  const {refresh:refreshNotes}=notes;
  useEffect(()=>{
    const refresh=()=>{refreshOptions();refreshNotes();};
    window.addEventListener(spaceChange,refresh);
    return ()=>window.removeEventListener(spaceChange,refresh);
  },[refreshOptions,refreshNotes]);
  return <div className="today-panels">
    <div className="today-panel-row">
      <Panel id="caixa-pessoal" icon={Inbox} title="Caixa de entrada" description="Capturas aguardando organização."
        action={<a className="operation-action" href="/caixa-de-entrada">Abrir caixa <ArrowRight size={16} aria-hidden="true"/></a>}>
        {options.data ? <p>{options.data.pending ? `${options.data.pending} ${options.data.pending===1?"captura pendente":"capturas pendentes"}` : "Tudo em dia."}</p>
          : <p role="status">{options.error?.message||"Carregando capturas…"}</p>}
      </Panel>
      <Panel id="notas-pessoais" icon={FileText} title="Anotações recentes" description="Retome seus últimos registros."
        action={<a className="operation-action" href="/anotacoes">Ver anotações <ArrowRight size={16} aria-hidden="true"/></a>}>
        {notes.data?.items.length ? <ul className="space-recent">{notes.data.items.slice(0,3).map(note=>
          <li key={note.id}><a href={noteHref(note.id)}>{note.title}</a></li>)}</ul>
          : <p role="status">{notes.error?.message || (notes.data?"Nenhuma anotação recente.":"Carregando anotações…")}</p>}
      </Panel>
    </div>
  </div>;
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
    {error && <div className="today-error" role="alert"><p>{error.message}</p>{error.status === 401
      ? <a className="crm-secondary" href="/signin-with-chatgpt?return_to=%2F">Entrar</a>
      : <button className="crm-secondary" type="button" onClick={refresh}>Tentar novamente</button>}</div>}
    {overview ? <WeeklyPulse initial={overview} /> : loading && <AccentSurface className="today-pulse" variant="wave" aria-busy="true" aria-label="Pulso da semana">
      <h2>Pulso da semana</h2><p role="status">Carregando dados do workspace…</p><div className="today-placeholder" aria-hidden="true" />
    </AccentSurface>}
    <TodayShortcuts />
    {(overview || loading) && <OverviewPanels overview={overview} loading={loading} />}
    <PersonalSpace/>
  </WorkspaceShell>;
}
