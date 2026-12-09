"use client";

import { useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, Check, Clapperboard, ClipboardList, Columns3, FileText, Layers, Lightbulb, Send } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { fold } from "./biblioteca/model";
import { activePieces, assetIssue, dateLabel, downloadUrl, editionFor, latest, memberName, nameUrl, opportunities, stages, today, type Edition, type HubData, type Piece } from "./model";
import type { EditorialDraft } from "./p09-model";
import type { Open } from "./editorial";
import type { Workflow } from "./forms";

const icons = [Lightbulb, Clapperboard, ClipboardList, Check, Send, Layers];
export const boardStages = ["Rascunho", ...stages] as const;
type BoardEntry = { draft: EditorialDraft; piece?: never; edition?: never } | { draft?: never; piece: Piece; edition: Edition };

export function editorialEntries(data: HubData): BoardEntry[] {
  const pieces = data.brand.archivedAt ? latest(data.pieces) : activePieces(data);
  const knownIds = new Set(data.pieces.map(piece => piece.id));
  return [
    ...(data.brand.archivedAt ? [] : (data.drafts || []).filter(item => !knownIds.has(item.id)).map(draft => ({ draft }))),
    ...pieces.flatMap(piece => {
      const edition = editionFor(data, piece);
      return edition ? [{ piece, edition }] : [];
    }),
  ];
}

export function entryFields(row: BoardEntry) {
  if (row.draft) return {
    ...row.draft.fields, id: row.draft.id, status: "Rascunho",
    title: row.draft.fields.title || "Pauta sem título",
  };
  return { ...row.edition, id: row.piece.id, status: row.piece.status };
}

function cover(data: HubData, entry: BoardEntry) {
  if (entry.draft) return;
  return entry.edition.assets.flatMap(pointer => {
    if (assetIssue(data, pointer, entry.edition.channel)) return [];
    const asset = data.assets.find(item => item.id === pointer.id && item.version === pointer.version);
    return asset?.file?.type.startsWith("image/") ? [asset] : [];
  })[0];
}

type Resume = (id: string) => void;
export function EditorialCard({ data, entry, resume, compact }: { data: HubData; entry: BoardEntry; resume: Resume; compact?: boolean }) {
  const item = entryFields(entry);
  const asset = !compact && cover(data, entry);
  const title = entry.draft
    ? <button className="p09-card-link" type="button" onClick={() => resume(item.id)}>{item.title}<span className="sr-only"> · Retomar rascunho</span></button>
    : <a className="p09-card-link" href={nameUrl(data.brand.id, "editorial", item.id)}>{item.title}</a>;
  return <div className="p09-board-card" data-status={item.status} data-compact={compact || undefined}>
    {asset && <img src={downloadUrl(data.brand.id, asset)} alt="" loading="lazy" />}
    {!compact && <small>{item.format || "Formato a definir"}{item.channel && " · " + item.channel}</small>}
    {title}
    {!compact && <small>{item.owner && memberName(data, item.owner)}{item.owner && item.due ? " · " : ""}{item.due ? dateLabel(item.due) : "Sem prazo"}</small>}
  </div>;
}

export function EditorialToday({ data, open, resume }: { data: HubData; open: Open; resume: Resume }) {
  const entries = editorialEntries(data);
  const queue = entries.filter(row => {
    const item = entryFields(row);
    return item.due && !["Publicada", "Avaliada"].includes(item.status);
  }).sort((a, b) => entryFields(a).due.localeCompare(entryFields(b).due));
  const stagesNow = ["Produção", "Revisão", "Aprovada"];
  const counts = ["Pauta", ...stagesNow, "Publicada"];
  const reuse = opportunities(data).slice(0, 3);
  return <div className="p09-today">
    <AccentSurface variant="wave" className="p09-hero">
      <div><span className="p09-kicker"><Clapperboard size={17} /> Hoje editorial</span><h1>Conteúdo</h1>
        <p>Planeje, produza, revise e publique os conteúdos da sua marca.</p>
        <button type="button" className="crm-primary" onClick={() => open({ type: "edition" })}>Nova pauta <ArrowRight size={19} /></button>
      </div>
      <div className="p09-hero-art" aria-hidden="true"><i><FileText /></i><i><Layers /></i><i><Check /></i><i><Send /></i></div>
    </AccentSurface>
    <nav className="p09-stat-grid" aria-label="Etapas da produção">{counts.map((status, index) => {
      const Icon = icons[index];
      return <a className="p09-panel p09-stat" key={status} href={nameUrl(data.brand.id, "editorial") + "&etapa=" + encodeURIComponent(status)}><span className="p09-view-icon"><Icon size={20} /></span><strong>{entries.filter(row => entryFields(row).status === status || status === "Publicada" && entryFields(row).status === "Avaliada").length}<small>{status}</small></strong></a>;
    })}</nav>
    <div className="p09-today-grid">
      <div className="p09-fields">
        <section className="p09-panel">
          <header className="p09-section-heading"><h2>Produção em andamento</h2><a href={nameUrl(data.brand.id, "editorial")} className="link-action">Ver Kanban <ArrowRight size={16} /></a></header>
          <div className="p09-today-columns">{stagesNow.map(status => <section key={status}><h3 data-status={status}>{status} <span>{entries.filter(row => entryFields(row).status === status).length}</span></h3>
            {entries.filter(row => entryFields(row).status === status).slice(0, 3).map(row => <EditorialCard compact key={entryFields(row).id} data={data} entry={row} resume={resume} />)}
          </section>)}</div>
        </section>
        <section className="p09-panel">
          <header className="p09-section-heading"><h2>Próximas entregas</h2><a href={nameUrl(data.brand.id, "planejamento")} className="link-action">Ver calendário <ArrowRight size={16} /></a></header>
          {queue.length ? <div className="p09-deadlines">{queue.slice(0, 6).map(row => {
            const item = entryFields(row);
            return <div key={item.id}><CalendarDays size={18} /><EditorialCard compact data={data} entry={row} resume={resume} /><small>{dateLabel(item.due)}{item.due < today() ? " · Atrasada" : ""}</small></div>;
          })}</div> : <p>Nenhuma entrega em aberto.</p>}
        </section>
        {!entries.some(row => entryFields(row).status === "Revisão") && <section className="p09-empty-callout"><span className="p09-view-icon"><Check /></span><div><h2>Nenhuma revisão pendente</h2><p>As versões enviadas para revisão aparecem aqui.</p></div></section>}
      </div>
      <aside className="p09-fields">
        <section className="p09-panel p09-home-side">
          <h2><Lightbulb size={22} /> Próximos passos</h2>
          <ol className="p09-next-actions">
            <li><button className="link-action" type="button" onClick={() => open({ type: "edition" })}>Crie uma pauta</button></li>
            <li><a href={nameUrl(data.brand.id, "editorial")}>Produza o material</a></li>
            <li><a href={nameUrl(data.brand.id, "editorial") + "&etapa=Revis%C3%A3o"}>Revise e aprove</a></li>
            <li><a href={nameUrl(data.brand.id, "resultados")}>Publique e acompanhe</a></li>
          </ol>
          <h3>Acessos rápidos</h3>
          <a className="p09-quick-link" href={nameUrl(data.brand.id, "biblioteca")}><Layers size={19} /> Biblioteca Visual <ArrowRight size={16} /></a>
          <a className="p09-quick-link" href={nameUrl(data.brand.id, "guia")}><BookOpen size={19} /> Guia passo a passo <ArrowRight size={16} /></a>
        </section>
        {reuse.length > 0 && <section className="p09-panel"><h2>Vale reaproveitar</h2>{reuse.map(item => <p key={item.publication.id}><a href={nameUrl(data.brand.id, "resultados", item.publication.id)}>{item.edition.title}</a> · {item.count} {item.edition.goal}</p>)}</section>}
        {!!data.drafts?.length && <section className="p09-panel"><h2>Seus rascunhos</h2>{data.drafts.map(item => <p key={item.id}><button className="link-action" type="button" onClick={() => resume(item.id)}>{item.fields.title || "Pauta sem título"}</button></p>)}</section>}
      </aside>
    </div>
  </div>;
}

const nextStage: Partial<Record<string, Partial<Record<string, Workflow>>>> = {
  Pauta: { Produção: "Produzir" },
  Produção: { Revisão: "Enviar para revisão" },
  Revisão: { Produção: "Solicitar ajustes", Aprovada: "Aprovar" },
  Publicada: { Avaliada: "Avaliar" },
};

export function EditorialBoard({ data, resume, open }: { data: HubData; resume: Resume; open: Open }) {
  const read = (name: string) => typeof window === "undefined" ? "" : new URLSearchParams(location.search).get(name) || "";
  const [query, search] = useState(() => read("busca"));
  const [status, filter] = useState(() => read("etapa"));
  const [notice, setNotice] = useState("");
  const rows = editorialEntries(data).filter(row => {
    const item = entryFields(row);
    return fold([item.title, item.format, item.channel, memberName(data, item.owner)].join(" ")).includes(fold(query.trim()));
  });
  function setFilter(name: "busca" | "etapa", value: string) {
    const url = new URL(location.href);
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
    history.replaceState(null, "", url);
    (name === "busca" ? search : filter)(value);
  }
  function move(piece: Piece, target: string) {
    if (piece.status === target) return;
    const action = nextStage[piece.status]?.[target];
    if (action) {
      setNotice("");
      open({ type: "workflow", piece, action });
    } else {
      setNotice("Essa mudança não está disponível nesta etapa. Abra a pauta para conferir o próximo passo.");
    }
  }
  return <div className="p09-fields p09-kanban">
    <div className="p09-board-tools">
      <span><Columns3 size={18} /> Kanban de produção</span>
      <label>Buscar pauta<input type="search" placeholder="Título ou formato" value={query} onChange={e => setFilter("busca", e.target.value)} /></label>
      <label>Etapa<select value={status} onChange={e => setFilter("etapa", e.target.value)}><option value="">Todas</option>{boardStages.map(stage => <option key={stage}>{stage}</option>)}</select></label>
    </div>
    {notice && <p role="status">{notice}</p>}
    <div className="p09-board-columns">
      {boardStages.filter(stage => status ? status === stage : stage !== "Rascunho" || rows.some(row => row.draft)).map(stage => {
        const entries = rows.filter(row => entryFields(row).status === stage);
        return <section className="p09-board-column" key={stage} aria-label={stage}
          onDragOver={e => { if (!data.brand.archivedAt) e.preventDefault(); }}
          onDrop={e => {
            if (data.brand.archivedAt) return;
            e.preventDefault();
            const piece = rows.find(row => row.piece?.id === e.dataTransfer.getData("text/plain"))?.piece;
            if (piece) move(piece, stage);
          }}>
          <header data-status={stage}><h2>{stage}</h2><span>{entries.length}</span></header>
          {!entries.length && <p className="p09-muted">Sem pautas</p>}
          {entries.map(row => <article key={entryFields(row).id} draggable={!!row.piece && !data.brand.archivedAt}
            onDragStart={e => { if (row.piece) e.dataTransfer.setData("text/plain", row.piece.id); }}>
            <EditorialCard data={data} entry={row} resume={resume} />
            {row.piece && !data.brand.archivedAt && nextStage[row.piece.status] && <details className="p09-card-actions"><summary>Ações</summary>{
              Object.entries(nextStage[row.piece.status] || {}).map(([target, action]) =>
                <button key={target} className="link-action" type="button" onClick={() => { if (row.piece) move(row.piece, target); }}>{action}</button>)
            }</details>}
          </article>)}
        </section>;
      })}
    </div>
  </div>;
}
