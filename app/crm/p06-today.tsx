"use client";

import { ArrowRight, BarChart3, CalendarDays, ChevronLeft, ChevronRight, CircleAlert, Handshake, History, Plus, Target, Wallet } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { dateLabel, money, offsetDay, stages, today, type Deal, type DealStage, type State } from "./model";
import { ReactivationAgenda } from "./p07-page";
import type { ReactivationAgendaItem } from "./p07-model";
import { originGroup } from "./p06-model";
import { monthBounds, useCommercialReport } from "./p06-report";
import { amount, dealName, queueGroup } from "./views";

export type QueueFilter = "" | "Vencidos" | "Hoje" | "Sem próximo passo" | "Pendentes";

const shortCommercialDay = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
});
export function CommercialDay({ day, change }: { day: string; change: (day: string) => void }) {
  return <div className="p06-day" data-eba-surface="soft-light">
    <button className="p06-icon" type="button" aria-label="Dia anterior" onClick={() => change(offsetDay(day, -1))}><ChevronLeft size={19} /></button>
    <label className="p06-day-value"><CalendarDays size={17} aria-hidden="true" />
      <time dateTime={day}>{shortCommercialDay.format(new Date(day + "T12:00:00Z"))}</time>
      <input type="date" value={day} aria-label="Dia da agenda comercial" onClick={(event) => {
        try { event.currentTarget.showPicker?.(); } catch { /* The focused native field supports direct entry. */ }
      }} onChange={(event) => {
        if (event.target.value) change(event.target.value);
      }} />
    </label>
    <button className="p06-icon" type="button" aria-label="Próximo dia" onClick={() => change(offsetDay(day, 1))}><ChevronRight size={19} /></button>
    {day !== today() && <button type="button" className="operation-action p06-day-reset" onClick={() => change(today())}>Hoje</button>}
  </div>;
}

export function ReturnRows({ state, deals, day, open, empty }: { state: State; deals: Deal[]; day: string; open: (deal: Deal) => void; empty: string }) {
  if (!deals.length) return <p>{empty}</p>;
  return <ul className="p06-return-rows">
    {deals.map((deal) => {
      const group = queueGroup(deal, day);
      return <li key={deal.id}><button type="button" className="p06-list-button" onClick={() => open(deal)}>
        <span><strong>{dealName(state, deal)}</strong><small>{deal.next || "Definir próximo passo"}</small></span>
        <span className="p06-return-date" data-late={group === "Vencidos"}><CalendarDays size={14} aria-hidden="true" />
          {group === "Hoje" ? "No dia" : deal.due ? dateLabel(deal.due) : "Sem data"}</span>
      </button></li>;
    })}
  </ul>;
}

export function NextReturns({ state, deals, open, showAll }: { state: State; deals: Deal[]; open: (deal: Deal) => void; showAll: () => void }) {
  const day = today();
  const next = deals.filter((deal) => deal.due && deal.next).sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id)).slice(0, 4);
  return <section className="p06-panel" data-eba-surface="soft-light">
    <div className="p06-panel-heading"><h3><CalendarDays /> Próximos retornos</h3>
      <button className="operation-action" type="button" onClick={showAll}>Ver todos <ArrowRight size={15} /></button></div>
    <ReturnRows state={state} deals={next} day={day} open={open} empty="Nenhum retorno com data neste recorte." />
  </section>;
}

function plural(count: number, singular: string, multiple: string) {
  return count + " " + (count === 1 ? singular : multiple);
}

export function CommercialToday({ state, day, deals, portfolio, mine, open, openRecord, schedule, showQueue, openFunnel, revision, reactivation }: {
  state: State; day: string; deals: Deal[]; portfolio: Deal[]; mine: boolean; open: (deal: Deal) => void;
  openRecord: (id: string) => void; schedule: () => void; showQueue: (filter: QueueFilter) => void;
  openFunnel: (stage?: DealStage) => void; revision: string;
  reactivation: { items:ReactivationAgendaItem[]; error:string };
}) {
  const reportQuery = useCommercialReport(monthBounds(day), revision);
  const { report } = reportQuery;
  const grouped = deals.map((deal) => ({ deal, group: queueGroup(deal, day) }));
  const appointments = grouped.filter(({ group }) => group === "Hoje").map(({ deal }) => deal);
  const late = grouped.filter(({ group }) => group === "Vencidos").map(({ deal }) => deal);
  const due = [...late, ...appointments].sort((a, b) => a.due.localeCompare(b.due) || b.updated.localeCompare(a.updated));
  const reactivations = due.filter((deal) => originGroup(deal.source) === "Reativação");
  const regularCount = due.length - reactivations.length;
  const focus = [
    regularCount ? "Acompanhar " + plural(regularCount, "retorno", "retornos") : "",
    reactivations.length + reactivation.items.length ? "acompanhar " + plural(reactivations.length + reactivation.items.length, "reativação", "reativações") : "",
  ].filter(Boolean).join(" e ");
  const handoffs = state.handoffs.filter((handoff) => handoff.date === day && (!mine || handoff.lead === state.me) &&
    state.deals.some((deal) => deal.id === handoff.deal && !deal.archivedAt));
  const cards = [
    { icon: Target, label: "Ações do dia", value: appointments.length + handoffs.length + reactivation.items.filter(item=>item.due===day).length },
    { icon: Handshake, label: "Oportunidades ativas", value: deals.length },
    { icon: History, label: "Follow-ups do dia", value: appointments.length },
    { icon: CircleAlert, label: "Retornos vencidos", value: late.length },
  ];
  const funnel = stages.map((stage, i) => ({ stage, count: report?.metrics[i]?.total ?? 0 }));
  const maximum = Math.max(1, ...funnel.map(({ count }) => count));
  const conversion = report?.metrics.at(-1);
  const goal = report?.goal.contracted;
  const contracted = report?.counts.contracted ?? 0;
  const progress = goal ? Math.round((contracted / goal) * 100) : 0;
  return <div className="p06-today-grid">
    <AccentSurface variant="wave" className="p06-focus">
      <Target size={42} aria-hidden="true" />
      <div><p className="eyebrow">Foco do dia</p><h2>{focus ? focus[0].toUpperCase() + focus.slice(1) + "." : "Nenhum retorno pendente nesta data."}</h2>
        {(due.length > 0 || reactivation.items.length>0) && <button type="button" className="operation-action" onClick={() => showQueue("Pendentes")}>Abrir fila de retornos <ArrowRight size={16} /></button>}
      </div>
    </AccentSurface>
    <section className="p06-agenda p06-panel" data-eba-surface="soft-light">
      <div className="p06-panel-heading"><h3><CalendarDays /> {mine ? "Minha agenda" : "Agenda comercial"}</h3>
        {deals.length > 0 && <button type="button" className="crm-primary p06-agenda-add" aria-label="Agendar retorno" onClick={schedule}><Plus size={18} /></button>}</div>
      {appointments.length || handoffs.length ? <ul className="p06-timeline">
        {appointments.map((deal) => <li key={deal.id}><small>Sem horário</small>
          <button type="button" className="p06-list-button" onClick={() => open(deal)}><strong>{dealName(state, deal)}</strong><span>{deal.next}</span></button></li>)}
        {handoffs.map((handoff) => <li key={handoff.deal}><small>Sem horário</small>
          <button type="button" className="p06-list-button" onClick={() => openRecord(handoff.deal)}><strong>{handoff.first}</strong><span>Passagem para atendimento</span></button></li>)}
      </ul> : !reactivation.items.length && <p>Nenhum compromisso para este dia.</p>}
      <ReactivationAgenda {...reactivation} day={day} />
    </section>
    <div className="p06-today-metrics p06-metrics">
      {cards.map(({ icon: Icon, label, value }) => <article className="p06-panel p06-metric" data-eba-surface="soft-light" key={label}>
        <Icon aria-hidden="true" /><div><strong>{value}</strong><span>{label}</span></div>
      </article>)}
    </div>
    <section className="p06-actions p06-panel" data-eba-surface="soft-light">
      <div className="p06-panel-heading"><h3><Target /> Próximas ações</h3>
        <button type="button" className="operation-action" onClick={() => showQueue("Pendentes")}>Ver todas <ArrowRight size={16} /></button></div>
      <ReturnRows state={state} deals={due.slice(0, 5)} day={day} open={open} empty="Nenhuma ação pendente até esta data." />
    </section>
    <section className="p06-mini-funnel p06-panel" data-eba-surface="soft-light">
      <div className="p06-panel-heading"><h3><BarChart3 /> Funil comercial</h3>
        <button type="button" className="operation-action" onClick={() => openFunnel()}>Abrir funil <ArrowRight size={16} /></button></div>
      {report ? <>
        <p className="p06-period-caption">Entradas por etapa · {new Date(day.slice(0, 7) + "-15T12:00:00Z").toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })}</p>
        <div className="p06-funnel-mini-body">
          <div className="p06-funnel-mini-plot" aria-hidden="true">{funnel.map(({ stage, count }, index) => <div key={stage}
            style={{ width: count / maximum * 100 + "%", opacity: Math.max(.42, 1 - index * .13) }} />)}</div>
          <ul>{funnel.map(({ stage, count }) => <li key={stage}><button className="p06-list-button" type="button" onClick={() => openFunnel(stage)}>{stage}<b>{count}</b></button></li>)}</ul>
        </div>
        <div className="p06-mini-conversion"><span>Conversão geral</span><strong>{conversion?.rate == null ? "—" : conversion.rate.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%"}</strong>
          <small>{conversion?.rate == null ? "Sem desfechos no período" : (conversion.advanced + conversion.lost) + " desfechos no período"}</small></div>
      </> : <p role={reportQuery.error ? "alert" : "status"}>{reportQuery.error || "Carregando o funil…"} {reportQuery.error && <button type="button" className="operation-action" onClick={reportQuery.retry}>Tentar novamente</button>}</p>}
    </section>
    <section className="p06-followups p06-panel" data-eba-surface="soft-light">
      <div className="p06-panel-heading"><h3><History /> Follow-ups do dia</h3>
        <button type="button" className="operation-action" onClick={() => showQueue("Hoje")}>Ver todos <ArrowRight size={16} /></button></div>
      <ReturnRows state={state} deals={appointments.slice(0, 5)} day={day} open={open} empty="Nenhum follow-up agendado nesta data." />
    </section>
    <div className="p06-finance p06-stack">
      <section className="p06-panel" data-eba-surface="soft-light">
        <h3><Wallet /> Receita recorrente em aberto</h3>
        <strong className="p06-finance-value">{amount(portfolio, "monthly")}{(portfolio.some((deal) => deal.monthly !== null) || !portfolio.length) && <small>/mês</small>}</strong>
        <p>{amount(portfolio, "once")} em projetos pontuais</p>
      </section>
      <section className="p06-panel" data-eba-surface="soft-light">
        <h3><Target /> Meta do mês</h3><p>Valor pontual em novos contratos</p>
        {report ? <>
          <strong className="p06-finance-value">{money(contracted)}{goal != null && <small> / {money(goal)}</small>}</strong>
          {goal ? <div className="p06-month-progress"><progress aria-label="Progresso da meta do mês" max={goal} value={Math.min(contracted, goal)} /><b>{progress}%</b></div> :
            <p>{goal === 0 ? "Meta configurada em zero." : "Meta a definir para este mês."}</p>}
        </> : <p role="status">{reportQuery.error ? "Meta indisponível no momento." : "Carregando a meta…"}</p>}
      </section>
    </div>
  </div>;
}
