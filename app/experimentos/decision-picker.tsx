"use client";

import { useState } from "react";
import { useWorkspaceQuery } from "../workspace/use-query";
import type { DecisionPage } from "./model";

export function DecisionPicker({ linked, disabled, save }: {
  linked: ReadonlySet<string>; disabled: boolean; save: (decision: string) => Promise<boolean>;
}) {
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selected, select] = useState("");
  const query = useWorkspaceQuery<DecisionPage>("/api/experimentos?" + new URLSearchParams({
    vista: "decisoes", q: filter, pagina: String(page),
  }), "Não foi possível buscar decisões.");
  const options = query.data?.rows.filter((row) => !linked.has(row.id)) || [];
  return <div>
    <form className="delivery-form" onSubmit={(event) => { event.preventDefault(); select(""); setFilter(term.trim()); setPage(1); }}>
      <label>Buscar decisão ou cliente<input type="search" maxLength={120} value={term} onChange={(event) => setTerm(event.target.value)} /></label>
      <button className="crm-secondary" type="submit">Buscar decisões</button>
    </form>
    {query.loading && <p role="status">Buscando decisões…</p>}
    {query.error && <p role="alert">{query.error.message} <button type="button" onClick={query.refresh}>Tentar novamente</button></p>}
    {query.data && <>
      {options.length ? <form className="delivery-form" onSubmit={async (event) => {
        event.preventDefault();
        if (selected && await save(selected)) select("");
      }}>
        <label>Decisão<select required value={selected} onChange={(event) => select(event.target.value)}><option value="">Selecione</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.client} · {option.title}</option>)}
        </select></label>
        <button className="crm-secondary" disabled={disabled || !selected}>Vincular</button>
      </form> : <p>Sem decisões disponíveis nesta página.</p>}
      {(page > 1 || query.data.next) && <div className="delivery-form">
        <button type="button" className="crm-secondary" disabled={page === 1} onClick={() => { select(""); setPage(page - 1); }}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" className="crm-secondary" disabled={!query.data.next} onClick={() => { select(""); setPage(page + 1); }}>Próxima</button>
      </div>}
    </>}
  </div>;
}
