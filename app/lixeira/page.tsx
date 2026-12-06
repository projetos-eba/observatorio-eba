"use client";

import { useRef, useState } from "react";
import { WorkspaceShell } from "../workspace/shell";
import { useWorkspaceQuery } from "../workspace/use-query";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { trashItemHref, trashKinds, trashLabels, type TrashEntry } from "./model";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "../execucao/workspace.css";
import "./workspace.css";

type Listing = { entries: TrashEntry[]; brands: { id: string; name: string }[]; next: boolean; enabled: boolean };
const timestamp = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default function TrashPage() {
  const [kind, setKind] = useState("");
  const [brand, setBrand] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const retry = useRef<{ key: string; command: string } | undefined>(undefined);
  const query = useWorkspaceQuery<Listing>("/api/lixeira?" + new URLSearchParams({ tipo: kind, marca: brand, pagina: String(page) }), "Não foi possível carregar a Lixeira.");

  async function restore(entry: TrashEntry) {
    if (busy) return;
    setBusy(entry.command);
    setError("");
    setNotice("");
    if (retry.current?.key !== entry.command) retry.current = { key: entry.command, command: crypto.randomUUID() };
    try {
      await writeWorkspace("/api/lixeira", {
        command: retry.current.command, action: "restore", kind: entry.kind, scope: entry.scope,
        target: entry.target, revision: entry.revision, entityVersion: entry.entityVersion,
      }, "Não foi possível restaurar o item.");
      retry.current = undefined;
      setNotice(entry.title + " foi restaurado.");
      if (page > 1 && query.data?.entries.length === 1) setPage(page - 1);
      else query.refresh();
    } catch (problem) {
      const failure = workspaceError(problem, "Não foi possível restaurar o item.");
      setError(failure.message);
      if (failure.status === 409) {
        retry.current = undefined;
        query.refresh();
      }
    } finally {
      setBusy("");
    }
  }

  return <WorkspaceShell current="/lixeira" title="Lixeira" canTrash={!!query.data}>
    <header className="delivery-heading"><h1>Lixeira</h1><p>Restaure clientes, conteúdos e materiais ao fluxo original.</p></header>
    {query.error && <p role="alert">{query.error.message}</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {query.loading && <p role="status">Carregando a Lixeira…</p>}
    {query.data && <>
      <div className="delivery-form">
        <label>Tipo<select value={kind} onChange={event => { setKind(event.target.value); setPage(1); }}>
          <option value="">Todos os tipos</option>
          {trashKinds.map(key => <option key={key} value={key}>{trashLabels[key]}</option>)}
        </select></label>
        <label>Marca<select value={brand} onChange={event => { setBrand(event.target.value); setPage(1); }}>
          <option value="">Todas as marcas</option>
          {brand && !query.data.brands.some(option => option.id === brand) && <option value={brand}>{brand}</option>}
          {query.data.brands.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
      </div>
      {!query.data.enabled && <p role="status">As alterações na Lixeira estão temporariamente pausadas.</p>}
      {!query.data.entries.length && <p>Nenhum item encontrado para estes filtros.</p>}
      <ul className="trash-entries">
        {query.data.entries.map(entry => <li className="trash-entry" key={entry.command}>
          <div>
            <a className="link-action" href={trashItemHref(entry)}>{entry.title}</a>
            <small>{trashLabels[entry.kind]} · {entry.brandName}</small>
            <small>{timestamp.format(new Date(entry.at))} · {entry.author}</small>
            {entry.parentArchived && <small>Restaure primeiro o cliente desta marca.</small>}
          </div>
          <button type="button" className="crm-secondary" aria-label={"Restaurar " + entry.title}
            disabled={!!busy || entry.parentArchived || !query.data?.enabled} onClick={() => void restore(entry)}>Restaurar</button>
        </li>)}
      </ul>
      {(page > 1 || query.data.next) && <nav className="trash-actions" aria-label="Páginas da Lixeira">
        <button type="button" className="crm-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" className="crm-secondary" disabled={!query.data.next} onClick={() => setPage(page + 1)}>Próxima</button>
      </nav>}
    </>}
  </WorkspaceShell>;
}
