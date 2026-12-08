"use client";

import { originGroup, toMoneyCents } from "./p06-model";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { ArrowRight, CalendarDays, ChevronDown, FileText, GripVertical, Handshake, Inbox, Target, UsersRound } from "lucide-react";
import { businessDay, offsetDay, dateLabel, money, stageDays, stages, today, type Deal, type DealStage, type State } from "./model";
import { dealName, memberName, queueGroup } from "./views";

const priorities = ["Vencidos", "Hoje", "Sem próximo passo", "Agendados"];
const dragType = "application/x-eba-opportunity";

type Actions = {
  state: State;
  open: (deal: Deal) => void;
  schedule: (deal: Deal) => void;
  move: (deal: Deal, stage: DealStage) => Promise<boolean>;
};

function JourneyCard({ deal, state, day, busy, open, schedule, move, drag, endDrag }: Actions & {
  deal: Deal;
  day: string;
  busy: boolean;
  drag: (event: DragEvent, deal: Deal) => void;
  endDrag: () => void;
}) {
  const [target, setTarget] = useState("");
  const name = dealName(state, deal);
  const age = stageDays(deal.stageSince, day);
  const priority = queueGroup(deal, day);
  const owner = memberName(state, deal.owner);
  const initials = owner.split(/\s+/).map((word) => word[0]).slice(0, 2).join("").toUpperCase();
  const estimate = toMoneyCents(deal.estimate || "");
  const limit = state.idleDays?.[originGroup(deal.source)] ?? state.idleDays?.[""] ?? 14;
  return <article className="journey-card" data-eba-surface="soft-light" aria-busy={busy || undefined}>
    <header>
      <h4><button className="deal-link" id={"journey-deal-" + deal.id} onClick={() => open(deal)}>{name}</button></h4>
      <span className="journey-grip" title="Arraste para mover" aria-hidden="true" draggable={!busy}
        onDragStart={(event) => drag(event, deal)} onDragEnd={endDrag}><GripVertical size={17} /></span>
    </header>
    <dl className="journey-money">
      {deal.monthly !== null && <div><dt className="sr-only">Mensal</dt><dd>{money(deal.monthly)} <small>/mês</small></dd></div>}
      {deal.once !== null && <div><dt className="sr-only">Pontual</dt><dd>{money(deal.once)} <small>pontual</small></dd></div>}
      {deal.monthly === null && deal.once === null && <div><dt className="sr-only">Valor estimado</dt><dd>{money(Number.isNaN(estimate) ? null : estimate)} {deal.estimate && <small>estimado</small>}</dd></div>}
    </dl>
    <div className="journey-meta"><span className="p06-initials" aria-hidden="true">{initials}</span><span className="journey-owner">{owner}</span></div>
    {age !== null && age >= limit && <p className="funnel-warning p06-card-alert">Em atenção · {age} dias</p>}
    <div className="journey-next">
      <span className={priority === "Vencidos" || priority === "Sem próximo passo" ? "funnel-warning" : ""}>{deal.next || "Sem próximo passo"}</span>
      <small><CalendarDays size={14} aria-hidden="true" />
        {deal.due ? <time dateTime={deal.due}>{priority === "Hoje" ? "Hoje" : dateLabel(deal.due)}</time> : "Sem data"}
        {priority === "Vencidos" ? " · Vencido" : ""}</small>
    </div>
    <details className="journey-card-actions">
      <summary aria-label={"Ações de " + name}>Ações <ChevronDown size={15} /></summary>
      <button className="operation-action journey-schedule" onClick={() => schedule(deal)}>
        {deal.next && deal.due ? "Reagendar retorno" : "Definir retorno"} <ArrowRight size={14} />
      </button>
      <form className="journey-move" onSubmit={(event) => {
        event.preventDefault();
        const stage = stages.find((value) => value === target);
        if (stage && stage !== deal.stage) void move(deal, stage);
      }}>
        <select value={target} onChange={(event) => setTarget(event.target.value)} aria-label={"Mover para, " + name} disabled={busy}>
          <option value="">Mover para…</option>
          {stages.filter((stage) => stage !== deal.stage).map((stage) => <option key={stage}>{stage}</option>)}
        </select>
        <button type="submit" className="crm-secondary" disabled={busy || !target} aria-label={"Mover " + name}>
          {busy ? "Salvando…" : "Mover"}
        </button>
      </form>
    </details>
  </article>;
}

export function JourneyBoard({ state, list, open, schedule, move, moving }: Actions & { list: Deal[]; moving: ReadonlySet<string> }) {
  const [expanded, setExpanded] = useState<Partial<Record<DealStage, boolean>>>({});
  const [dragged, setDragged] = useState<Deal | null>(null);
  const [over, setOver] = useState<DealStage | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ id: string; stage: DealStage } | null>(null);
  const lastFocus = useRef<typeof focusTarget>(null);
  const day = today();
  const forecast = list.filter((deal) => deal.closing && deal.closing >= day && deal.closing <= offsetDay(day, 30))
    .map((deal) => toMoneyCents(deal.estimate || "")).filter((value): value is number => value !== null && Number.isFinite(value));
  const sorted = [...list].sort((a, b) =>
    priorities.indexOf(queueGroup(a, day)) - priorities.indexOf(queueGroup(b, day)) ||
    a.due.localeCompare(b.due) || dealName(state, a).localeCompare(dealName(state, b), "pt-BR") ||
    a.id.localeCompare(b.id));
  const columns = stages.map((stage) => ({ stage, cards: sorted.filter((deal) => deal.stage === stage) }));
  const firstFilled = columns.find(({ cards }) => cards.length)?.stage ?? stages[0];

  useEffect(() => {
    if (!focusTarget || focusTarget === lastFocus.current || moving.has(focusTarget.id)) return;
    if (list.find((deal) => deal.id === focusTarget.id)?.stage === focusTarget.stage) {
      lastFocus.current = focusTarget;
      document.getElementById("journey-deal-" + focusTarget.id)?.focus();
    }
  }, [focusTarget, moving, list]);

  function endDrag() {
    setDragged(null);
    setOver(null);
  }
  async function transfer(deal: Deal, stage: DealStage, keyboardOrTouch: boolean) {
    const moved = await move(deal, stage);
    if (moved) {
      setExpanded((previous) => ({ ...previous, [stage]: true }));
      if (keyboardOrTouch) setFocusTarget({ id: deal.id, stage });
    }
    return moved;
  }

  return <>
    {!list.length && <p className="journey-empty" role="status">Nenhuma oportunidade em aberto corresponde à seleção.</p>}
    <div className="p06-metrics p06-journey-metrics">
      {([{ stage: "Entrada", icon: UsersRound }, { stage: "Diagnóstico", icon: Target }, { stage: "Proposta", icon: FileText }, { stage: "Negociação", icon: Handshake }] as const)
        .map(({ stage, icon: Icon }) => <article className="p06-panel p06-metric" data-eba-surface="soft-light" key={stage}>
          <Icon aria-hidden="true" /><div><span>{stage}</span><strong>{columns.find((column) => column.stage === stage)?.cards.length ?? 0}</strong></div>
        </article>)}
    </div>
    <div className="p06-board-caption"><span><strong>{list.length}</strong> oportunidades ativas</span>
      <span>Previsão em 30 dias <strong>{money(forecast.length ? forecast.reduce((sum, value) => sum + value, 0) : null)}</strong></span></div>
    <section className="journey-board" aria-label="Quadro de oportunidades" tabIndex={0}>
      {columns.map(({ stage, cards }) => {
        const shown = expanded[stage] ?? stage === firstFilled;
        return <section className="journey-lane" data-eba-surface="soft-light" key={stage} aria-label={stage} data-open={shown}
          data-drop-target={over === stage || undefined}
          onDragOver={(event) => {
            if (!dragged || moving.has(dragged.id) || dragged.stage === stage || !event.dataTransfer.types.includes(dragType)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setOver(stage);
          }}
          onDragLeave={(event) => {
            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
              setOver((active) => active === stage ? null : active);
            }
          }}
          onDrop={(event) => {
            if (!dragged || dragged.stage === stage || event.dataTransfer.getData(dragType) !== dragged.id) return;
            event.preventDefault();
            endDrag();
            void transfer(dragged, stage, false);
          }}>
          <h3 className="journey-stage-desktop">{stage} <span>{cards.length}</span></h3>
          <h3 className="journey-stage-mobile"><button type="button" aria-expanded={shown} aria-controls={"journey-stage-" + stage}
            onClick={() => setExpanded((previous) => ({ ...previous, [stage]: !shown }))}>
            {stage} <span>{cards.length}</span><ChevronDown size={17} aria-hidden="true" />
          </button></h3>
          <div id={"journey-stage-" + stage} className="journey-cards">
            {!cards.length && <p className="journey-lane-empty">Nenhuma oportunidade</p>}
            {cards.map((deal) => <JourneyCard key={deal.id} state={state} deal={deal} day={day} busy={moving.has(deal.id)}
              open={open} schedule={schedule} move={(item, target) => transfer(item, target, true)} endDrag={endDrag}
              drag={(event, item) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData(dragType, item.id);
                setDragged(item);
              }} />)}
          </div>
        </section>;
      })}
    </section>
  </>;
}

export function CompletedSales({ state, list, open }: Pick<Actions, "state" | "open"> & { list: Deal[] }) {
  const [status, setStatus] = useState("Ganho");
  const [month, setMonth] = useState("");
  const [search, setSearch] = useState("");
  const closedAt = new Map(state.activities.filter((activity) => activity.kind === "Venda ganha" || activity.kind === "Perda")
    .map((activity) => [activity.deal, activity.at]));
  const sales = list.filter((deal) => deal.status === status)
    .map((deal) => ({ deal, date: closedAt.get(deal.id), text: [dealName(state, deal), deal.source, deal.service].join(" ") }))
    .filter((row) => (!month || (row.date && businessDay(new Date(row.date)).startsWith(month))) &&
      row.text.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR").trim()))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || a.deal.id.localeCompare(b.deal.id));
  const pointSales = sales.flatMap(({ deal }) => deal.once === null ? [] : [deal.once]);
  const recurringSales = sales.flatMap(({ deal }) => deal.monthly === null ? [] : [deal.monthly]);
  const total = pointSales.reduce((sum, amount) => sum + amount, 0);
  const months = new Map<string, number>();
  for (const { deal, date } of sales) {
    if (!date || deal.once === null) continue;
    const key = businessDay(new Date(date)).slice(0, 7);
    months.set(key, (months.get(key) ?? 0) + deal.once);
  }
  return <div className="p06-stack">
    <div className="p06-report-filter">
      <label>Situação <select value={status} onChange={(event) => setStatus(event.target.value)}><option value="Ganho">Ganhos</option><option value="Perdido">Perdas</option></select></label>
      <label>Período <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
      <label>Buscar no histórico <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Oportunidade, origem ou serviço" /></label>
      {month && <button className="crm-secondary" type="button" onClick={() => setMonth("")}>Todos os períodos</button>}
    </div>
    <div className="p06-metrics">
      <article className="p06-panel p06-metric" data-eba-surface="soft-light"><div><span>{status === "Ganho" ? "Vendas concluídas" : "Oportunidades perdidas"}</span><strong>{sales.length}</strong></div></article>
      {status === "Ganho" && <>
        <article className="p06-panel p06-metric" data-eba-surface="soft-light"><div><span>Valor pontual contratado</span><strong>{money(pointSales.length ? total : null)}</strong></div></article>
        <article className="p06-panel p06-metric" data-eba-surface="soft-light"><div><span>Ticket médio pontual</span><strong>{money(pointSales.length ? Math.round(total / pointSales.length) : null)}</strong><small>{pointSales.length} vendas com valor pontual</small></div></article>
        <article className="p06-panel p06-metric" data-eba-surface="soft-light"><div><span>Mensalidade contratada</span><strong>{money(recurringSales.length ? recurringSales.reduce((sum, amount) => sum + amount, 0) : null)}</strong></div></article>
      </>}
    </div>
    {status === "Ganho" && !!months.size && <section className="p06-panel p06-stack" data-eba-surface="soft-light"><h3>Valor pontual por mês</h3>
      {[...months].slice(0, 12).reverse().map(([key, value]) => <div className="p06-sales-month" key={key}>
        <span>{key.slice(5)}/{key.slice(0, 4)}</span><progress max={Math.max(1, ...months.values())} value={value} aria-label={"Valor pontual " + key} /><b>{money(value)}</b></div>)}</section>}
    {sales.length ? <table className="operation-queue journey-sales">
      <thead><tr><th scope="col">Oportunidade</th><th scope="col">Encerramento</th><th scope="col">{status === "Ganho" ? "Valores contratados" : "Motivo"}</th><th scope="col">Ações</th></tr></thead>
      <tbody>{sales.map(({ deal, date }) => <tr key={deal.id}>
        <th scope="row">{dealName(state, deal)}<small className="p06-help p06-sales-meta">{deal.service || "Serviço a definir"} · {deal.source || "Origem a definir"}</small></th>
        <td><span className="journey-sales-label">Encerramento</span>{date ? <time dateTime={date}>{dateLabel(businessDay(new Date(date)))}</time> : "Data indisponível"}</td>
        <td>{status === "Ganho" ? <div className="journey-sale-values"><span>Mensal {money(deal.monthly)}</span><span>Pontual {money(deal.once)}</span></div> : deal.reason || "Sem motivo registrado"}</td>
        <td><div className="journey-sale-actions">
          <button className="crm-secondary" onClick={() => open(deal)}>Abrir oportunidade</button>
          {deal.company && state.handoffs.some((row) => row.deal === deal.id) && <a className="operation-action" href={"/carteira?" + new URLSearchParams({ vista: "contas", conta: deal.company })}>
            Abrir ficha do cliente <ArrowRight size={15} />
          </a>}
        </div></td>
      </tr>)}</tbody>
    </table> : <div className="crm-empty"><Inbox size={28} /><h3>Nenhum encerramento nesta seleção</h3><p>Altere o período ou a situação para procurar outras oportunidades.</p></div>}
  </div>;
}
