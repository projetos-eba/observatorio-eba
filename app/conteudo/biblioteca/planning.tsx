"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, BarChart3, Bookmark, CalendarDays, List, Plus } from "lucide-react";
import { DeleteButton } from "@/components/ui/delete-button";
import { dateLabel, monday, offsetDay, today, weekLabel, type HubData } from "../model";
import type { Dialog } from "../forms";
import { boardStages, EditorialCard, editorialEntries, entryFields } from "../p09-board";
import { useSavedMaterials } from "./board";
import { fold, libraryUrl } from "./model";

const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const toDate = (value: string) => new Date(value + "T12:00:00Z");
const get = (name: string) => typeof window === "undefined" ? "" : new URLSearchParams(location.search).get(name) || "";
type View = "month" | "week" | "list";
const views = [{ id: "month", label: "Mês", icon: CalendarDays }, { id: "week", label: "Semana", icon: CalendarDays }, { id: "list", label: "Linha do tempo", icon: List }] as const;

export function Planning({ hub, open, resume }: { hub: HubData; open: (d: Dialog) => void; resume: (id: string) => void }) {
  const now = today();
  const [anchor, setAnchor] = useState(() => /^\d{4}-\d{2}-\d{2}$/.test(get("data")) && !Number.isNaN(toDate(get("data")).valueOf()) ? get("data") : now);
  const [view, setView] = useState<View>(() => views.find(item => item.id === get("exibicao"))?.id || "month");
  const [status, setStatus] = useState(() => get("etapa"));
  const [owner, setOwner] = useState(() => get("responsavel"));
  const [channel, setChannel] = useState(() => get("canal"));
  const [format, setFormat] = useState(() => get("formato"));
  const [term, search] = useState(() => get("busca"));
  const [mobileDay, setMobileDay] = useState("");
  const { refs, toggle } = useSavedMaterials(hub);
  const { id: brand, archivedAt } = hub.brand;
  const all = editorialEntries(hub);
  const month = anchor.slice(0, 7);
  const day0 = toDate(month + "-01");
  const y = day0.getUTCFullYear(), m = day0.getUTCMonth();
  const leading = (day0.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const gridDays = view === "week"
    ? Array.from({ length: 7 }, (_, index) => offsetDay(monday(anchor), index))
    : Array.from({ length: Math.ceil((leading + count) / 7) * 7 }, (_, index) => offsetDay(month + "-01", index - leading));
  const entries = all.filter(row => {
    const item = entryFields(row);
    return view === "week" ? gridDays.includes(item.due) : item.due.startsWith(month + "-");
  });
  const filter = (row: (typeof all)[number]) => {
    const item = entryFields(row);
    return (!status || item.status === status) && (!owner || item.owner === owner) &&
      (!channel || item.channel === channel) && (!format || item.format === format) &&
      fold([item.title, item.format, item.channel].join(" ")).includes(fold(term.trim()));
  };
  const visible = entries.filter(filter).sort((a, b) => entryFields(a).due.localeCompare(entryFields(b).due));
  const unscheduled = all.filter(row => !entryFields(row).due && filter(row));
  const relevant = mobileDay && gridDays.includes(mobileDay) ? mobileDay : gridDays.includes(now) ? now : anchor;
  const group = new Map<string, typeof visible>();
  for (const row of visible) {
    const date = entryFields(row).due;
    group.set(date, [...(group.get(date) || []), row]);
  }
  function update(name: string, value: string, set: (value: string) => void) {
    const url = new URL(location.href);
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
    history.replaceState(null, "", url);
    set(value);
  }
  const setDate = (value: string) => { setMobileDay(""); update("data", value, setAnchor); };
  function move(offset: number) {
    setDate(view === "week" ? offsetDay(anchor, 7 * offset) : new Date(Date.UTC(y, m + offset, 1, 12)).toISOString().slice(0, 10));
  }
  const create = (due: string) => open({ type: "edition", due, seed: { refs } });
  const heading = view === "week" ? weekLabel(monday(anchor)) : monthName.format(day0);
  const card = (row: (typeof all)[number]) => <EditorialCard key={entryFields(row).id} data={hub} entry={row} resume={resume} compact />;

  return <div className="p09-planning p09-fields">
    <div className="p09-plan-bar">
      <div className="crm-switch" role="group" aria-label="Visualização do planejamento">
        {views.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={view === id} onClick={() => update("exibicao", id, value => setView(value as View))}><Icon size={16} />{label}</button>)}
      </div>
      <div className="p09-period">
        <button type="button" className="hub-icon-button" aria-label="Período anterior" onClick={() => move(-1)}><ArrowLeft size={20} /></button>
        <strong>{heading}</strong>
        <button type="button" className="hub-icon-button" aria-label="Próximo período" onClick={() => move(1)}><ArrowRight size={20} /></button>
        <button type="button" className="link-action" onClick={() => setDate(now)}>Hoje</button>
      </div>
    </div>
    <details className="p09-panel p09-plan-filters">
      <summary>Filtros{[status, owner, channel, format, term].filter(Boolean).length ? " · " + [status, owner, channel, format, term].filter(Boolean).length : ""}</summary>
      <div>
        <label>Buscar pauta<input type="search" placeholder="Título, canal ou formato" value={term} onChange={e => update("busca", e.target.value, search)} /></label>
        <label>Status<select value={status} onChange={e => update("etapa", e.target.value, setStatus)}><option value="">Todos</option>{boardStages.map(stage => <option key={stage}>{stage}</option>)}</select></label>
        <label>Responsável<select value={owner} onChange={e => update("responsavel", e.target.value, setOwner)}><option value="">Todos</option>{hub.members.map(member => <option value={member.id} key={member.id}>{member.name}</option>)}</select></label>
        <label>Canal<select value={channel} onChange={e => update("canal", e.target.value, setChannel)}><option value="">Todos</option>{[...new Set(all.map(row => entryFields(row).channel))].filter(Boolean).map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Formato<select value={format} onChange={e => update("formato", e.target.value, setFormat)}><option value="">Todos</option>{[...new Set(all.map(row => entryFields(row).format))].filter(Boolean).map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
    </details>
    <div className="p09-plan-grid">
      <section aria-label={view === "list" ? "Linha do tempo" : "Calendário editorial"}>
        {view !== "list" && <>
          <div className="p09-calendar" data-week={view === "week" || undefined}>
            {weekdays.map(day => <b className="p09-weekday" key={day}>{day}</b>)}
            {gridDays.map(day => <section key={day} className="p09-day" aria-label={dateLabel(day)}
              data-today={day === now || undefined} data-selected={relevant === day || undefined}
              data-outside={view === "month" && !day.startsWith(month) || undefined}>
              <div className="p09-day-head">
                <button type="button" aria-label={dateLabel(day)} aria-pressed={relevant === day} onClick={() => setMobileDay(day)}>{Number(day.slice(-2))}</button>
                {!archivedAt && <button type="button" className="p09-day-add hub-icon-button" aria-label={"Criar pauta em " + dateLabel(day)} onClick={() => create(day)}><Plus size={15} /></button>}
              </div>
              {(group.get(day) || []).length > 0 && <span className="p09-day-dot" aria-hidden />}
              <div className="p09-day-cards">{(group.get(day) || []).map(card)}</div>
              {day === now && !archivedAt && !group.get(day)?.length && <button className="p09-day-empty" type="button" onClick={() => create(day)}><Plus size={15} /> Criar pauta</button>}
            </section>)}
          </div>
          <section className="p09-panel p09-mobile-agenda">
            <header className="p09-section-heading"><h2>{dateLabel(relevant)}</h2>{!archivedAt && <button type="button" className="crm-primary" onClick={() => create(relevant)}><Plus size={17} /> Nova pauta</button>}</header>
            {group.get(relevant)?.length ? group.get(relevant)?.map(card) : <p>Nenhuma pauta neste dia.</p>}
          </section>
        </>}
        {view === "list" && <div className="p09-fields">
          {!group.size && <section className="p09-panel"><p>Nenhuma pauta neste período com os filtros atuais.</p></section>}
          {[...group].map(([date, items]) => <section className="p09-panel p09-agenda-group" key={date}>
            <header className="p09-section-heading"><h2>{dateLabel(date)}</h2>{!archivedAt && <button type="button" className="crm-secondary" onClick={() => create(date)}><Plus size={17} /> Criar pauta</button>}</header>
            {items.map(card)}
          </section>)}
        </div>}
        {!!unscheduled.length && <section className="p09-panel p09-agenda-group"><h2>Rascunhos sem prazo</h2>{unscheduled.map(card)}</section>}
      </section>
      <aside className="p09-fields" aria-label="Resumo e referências">
        <section className="p09-panel p09-plan-side">
          <h2><BarChart3 size={20} /> Resumo {view === "week" ? "da semana" : "do mês"}</h2>
          <ul>{boardStages.map(stage => <li key={stage}><span data-status={stage}>{stage}</span><b>{entries.filter(row => entryFields(row).status === stage).length}</b></li>)}</ul>
        </section>
        <section className="p09-panel p09-plan-side">
          <h2><Bookmark size={20} /> Minha pauta</h2>
          {refs.length ? <ul>{refs.map(item => <li key={item.id}><a href={libraryUrl(brand, item.id, item.version)}>{item.title}</a><DeleteButton label={"Retirar da pauta: " + item.title} onClick={() => toggle(item)} /></li>)}</ul>
            : <p>Salve materiais na Biblioteca para usar na próxima pauta.</p>}
          <a className="link-action" href={libraryUrl(brand)}>Ver referências <ArrowRight size={16} /></a>
        </section>
      </aside>
    </div>
  </div>;
}
