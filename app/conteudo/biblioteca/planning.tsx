"use client";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CalendarDays,
  CircleHelp,
  List,
  Plus,
} from "lucide-react";
import { DeleteButton } from "@/components/ui/delete-button";
import {
  activePieces,
  dateLabel,
  editionFor,
  latest,
  nameUrl,
  stages,
  today,
  type HubData,
} from "../model";
import type { Dialog } from "../forms";
import { useSavedMaterials } from "./board";
import { fold, libraryUrl } from "./model";

const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const monthFormat = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const asDate = (month: string) => new Date(month + "-01T12:00:00Z");

export function Planning({
  hub,
  open,
}: {
  hub: HubData;
  open: (d: Dialog) => void;
}) {
  const now = today();
  const [month, setMonth] = useState(now.slice(0, 7));
  const [view, setView] = useState<"month" | "list">("month");
  const [status, setStatus] = useState("");
  const [term, search] = useState("");
  const { refs, toggle } = useSavedMaterials(hub);
  const brand = hub.brand.id;
  const d = asDate(month);
  const first = (d.getUTCDay() + 6) % 7;
  const year = d.getUTCFullYear(),
    index = d.getUTCMonth();
  const days = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const entries = (hub.brand.archivedAt ? latest(hub.pieces) : activePieces(hub))
    .flatMap((piece) => {
      const edition = editionFor(hub, piece);
      return edition?.due.startsWith(month + "-") ? [{ piece, edition }] : [];
    })
    .sort(
      (a, b) =>
        a.edition.due.localeCompare(b.edition.due) ||
        a.edition.title.localeCompare(b.edition.title, "pt-BR"),
    );
  const visible = entries.filter(
    ({ piece, edition }) =>
      (!status || piece.status === status) &&
      fold([edition.title, edition.channel, edition.format].join(" ")).includes(
        fold(term.trim()),
      ),
  );
  const byDate = new Map<string, typeof visible>();
  for (const entry of visible) {
    const date = entry.edition.due;
    byDate.set(date, [...(byDate.get(date) || []), entry]);
  }
  const upcoming = entries
    .filter(
      ({ edition, piece }) =>
        edition.due >= now && !["Publicada", "Avaliada"].includes(piece.status),
    )
    .slice(0, 4);
  function move(offset: number) {
    setMonth(
      new Date(Date.UTC(year, index + offset, 1)).toISOString().slice(0, 7),
    );
  }
  function create(due: string) {
    open({ type: "edition", due, seed: { refs } });
  }
  function item({ piece, edition }: (typeof entries)[number]) {
    return (
      <a
        className="bc-plan-entry"
        key={piece.id}
        href={nameUrl(brand, "editorial", piece.id)}
      >
        <span className="bc-plan-status" data-status={piece.status}>
          {piece.status}
        </span>
        <strong>{edition.title}</strong>
        <small>
          {edition.channel} · {edition.format}
        </small>
      </a>
    );
  }
  return (
    <div className="bc-planner">
      <div className="bc-plan-intro">
        <p>
          <CalendarDays size={22} /> Escolha o dia em que quer concluir a peça.
          Abra uma pauta para acompanhar a produção.
        </p>
        <a className="crm-secondary" href={nameUrl(brand, "guia")}>
          <CircleHelp size={18} /> Ver o guia
        </a>
      </div>
      <div className="bc-plan-layout">
        <section
          className="bc-plan-main hub-panel"
          aria-label="Calendário editorial"
        >
          <div className="bc-month">
            <button
              className="crm-secondary"
              aria-label="Mês anterior"
              onClick={() => move(-1)}
            >
              <ArrowLeft size={19} />
            </button>
            <h2>
              {monthFormat
                .format(d)
                .replace(/^./, (c) => c.toLocaleUpperCase("pt-BR"))}
            </h2>
            <button
              className="crm-secondary"
              aria-label="Próximo mês"
              onClick={() => move(1)}
            >
              <ArrowRight size={19} />
            </button>
            <button
              className="link-action"
              onClick={() => setMonth(now.slice(0, 7))}
            >
              Mês atual
            </button>
          </div>
          <div className="bc-plan-filters">
            <div
              className="bc-view-toggle"
              role="group"
              aria-label="Exibição do planejamento"
            >
              <button
                className="crm-secondary"
                aria-pressed={view === "month"}
                onClick={() => setView("month")}
              >
                <CalendarDays size={17} /> Mês
              </button>
              <button
                className="crm-secondary"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                <List size={17} /> Lista
              </button>
            </div>
            <label>
              Etapa
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Todas as etapas</option>
                {stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Buscar pauta
              <input
                type="search"
                value={term}
                onChange={(e) => search(e.target.value)}
                placeholder="Título ou formato"
              />
            </label>
          </div>
          {!visible.length && (
            <p role="status">
              {entries.length
                ? "Nenhuma pauta corresponde aos filtros."
                : "Este mês ainda está livre. Escolha um dia para criar a primeira pauta."}
            </p>
          )}
          {view === "month" && (
            <div className="bc-month-grid">
              {weekdays.map((day) => (
                <span className="bc-weekday" key={day}>
                  {day}
                </span>
              ))}
              {Array.from({ length: first }, (_, i) => (
                <div className="bc-day-gap" key={"gap" + i} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const date = month + "-" + String(i + 1).padStart(2, "0");
                const contents = byDate.get(date) || [];
                return (
                  <section
                    key={date}
                    className="bc-day"
                    aria-label={dateLabel(date)}
                    data-today={date === now}
                  >
                    <div className="bc-day-top">
                      <strong>{i + 1}</strong>
                      {!hub.brand.archivedAt && <button
                        className="crm-secondary"
                        aria-label={"Criar pauta em " + dateLabel(date)}
                        onClick={() => create(date)}
                      >
                        <Plus size={17} />
                      </button>}
                    </div>
                    {contents.map(item)}
                  </section>
                );
              })}
            </div>
          )}
          {(view === "list" || visible.length > 0) && (
            <div className="bc-plan-list" data-mode={view}>
              {[...byDate].map(([date, items]) => (
                <section key={date}>
                  <h3>{dateLabel(date)}</h3>
                  {items.map(item)}
                </section>
              ))}
            </div>
          )}
          {!hub.brand.archivedAt && <button
            className="crm-primary"
            onClick={() =>
              create(month === now.slice(0, 7) ? now : month + "-01")
            }
          >
            <Plus size={18} /> Criar pauta
          </button>}
        </section>
        <aside
          className="bc-plan-sidebar"
          aria-label="Resumo e materiais salvos"
        >
          <section className="hub-panel bc-saved">
            <h2>Resumo do mês</h2>
            <p>
              <b>{entries.length}</b>{" "}
              {entries.length === 1 ? "pauta planejada" : "pautas planejadas"}
            </p>
            <ul className="bc-status-summary">
              {stages.map((s) => (
                <li key={s}>
                  <span className="bc-plan-status" data-status={s}>
                    {s}
                  </span>
                  <b>{entries.filter((e) => e.piece.status === s).length}</b>
                </li>
              ))}
            </ul>
          </section>
          <section className="hub-panel bc-saved">
            <h2>
              <Bookmark size={21} /> Minha pauta
            </h2>
            {refs.length ? (
              <>
                <p>
                  {refs.length}{" "}
                  {refs.length === 1 ? "material salvo" : "materiais salvos"}.
                  Escolha um dia para usar a seleção.
                </p>
                <ul className="bc-saved-list">
                  {refs.map((r) => (
                    <li key={r.id}>
                      <a href={libraryUrl(brand, r.id, r.version)}>{r.title}</a>
                      <DeleteButton
                        label={"Retirar da pauta: " + r.title}
                        onClick={() => toggle(r)}
                      />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>Os materiais que você salvar na Biblioteca aparecem aqui.</p>
            )}
            <a className="crm-secondary" href={libraryUrl(brand)}>
              Abrir Biblioteca <ArrowRight size={17} />
            </a>
            {brand === "eba" && (
              <a
                className="crm-secondary"
                href={libraryUrl(brand) + "&tipo=Pauta"}
              >
                Ideias da grade de 30 dias <ArrowRight size={17} />
              </a>
            )}
          </section>
          {!!upcoming.length && (
            <section className="hub-panel bc-saved">
              <h2>Próximas entregas</h2>
              {upcoming.map((entry) => (
                <div key={entry.piece.id}>
                  <small>{dateLabel(entry.edition.due)}</small>
                  {item(entry)}
                </div>
              ))}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
