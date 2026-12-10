"use client";

import { useState } from "react";
import { accessDenied, workspaceError, writeWorkspace, type WorkspaceRequestError } from "../../workspace/http";
import { useWorkspaceQuery } from "../../workspace/use-query";
import { WorkspaceShell } from "../../workspace/shell";
import { dateLabel } from "../../crm/model";
import { signalHref } from "../flow-model";
import type { NewsPage } from "../news-model";
import "../../crm/workspace.css";
import "../../workspace/operation.css";
import "../../execucao/workspace.css";

const triggers = { manual: "Manual", scheduled: "Automática", unknown: "Origem anterior" };
const localTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default function News() {
  const [relevant, setRelevant] = useState(true);
  const [page, setPage] = useState(1);
  const [writeError, setWriteError] = useState<WorkspaceRequestError>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const url = "/api/sources?" + new URLSearchParams({ pagina: String(page), relevantes: relevant ? "1" : "0" });
  const query = useWorkspaceQuery<NewsPage & { admin: boolean }>(url, "Radar indisponível.");
  const error = writeError || query.error;
  const data = accessDenied(writeError) ? undefined : query.data;
  const { loading, refresh } = query;

  async function command(id?: string) {
    if (busy || loading) return;
    setBusy(true); setWriteError(undefined); setNotice("");
    try {
      const content = await writeWorkspace<{ href?: string; message?: string }>("/api/sources", id ? { id } : {}, "Não foi possível concluir a operação no Radar.");
      if (content.href) window.location.assign(content.href);
      else { setNotice(content.message || "Histórico de coleta atualizado."); refresh(); }
    } catch (problem) { setWriteError(workspaceError(problem, "Não foi possível concluir a operação no Radar.")); }
    finally { setBusy(false); }
  }
  return <WorkspaceShell current="/radar" title="Radar de novidades">
    <header className="delivery-heading"><h1>Radar de novidades</h1><p>Mudanças nas plataformas e histórico das fontes oficiais.</p>
      <a className="crm-secondary" href="/radar#radar">Abrir análises</a></header>
    <div className="delivery-form">
      <label>Novidades<select value={relevant ? "relevantes" : "todas"} onChange={(event) => { setRelevant(event.target.value === "relevantes"); setPage(1); setWriteError(undefined); }}>
        <option value="relevantes">Mudanças relevantes</option><option value="todas">Todas as notícias</option>
      </select></label>
      {data?.admin && <button className="crm-secondary" type="button" disabled={busy || loading} onClick={() => void command()}>Consultar fontes</button>}
      {data?.fetchedAt && <span>Última coleta · {localTime.format(new Date(data.fetchedAt))}</span>}
    </div>
    {error && <p className="crm-error" role="alert">{error.message} {error.status === 401 ? <a href="/signin-with-chatgpt?return_to=%2Fradar%2Ffontes">Entrar</a> :
      <button type="button" onClick={() => { setWriteError(undefined); if (accessDenied(writeError)) query.reset(); else refresh(); }}>Tentar novamente</button>}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">Carregando notícias…</p>}
    {data && !loading && data.groups.length === 0 && <p className="operation-empty">
      {relevant ? <>Nenhuma mudança relevante neste recorte. <button className="crm-secondary" onClick={() => { setRelevant(false); setPage(1); setWriteError(undefined); }}>Ver todas as notícias</button></> :
        <>Ainda não há notícias coletadas. <a href="/radar#radar">Ver análises registradas</a></>}
    </p>}
    {data?.groups.map(({ id, items: [item, ...others] }) => <article className="delivery-panel" key={id}>
      <h2>{item.title}</h2><p>{item.source} · {dateLabel(item.sourceDate)} · {item.reason}</p>
      {item.summary && <p>{item.summary}</p>}
      <div className="delivery-form"><a className="crm-secondary" href={item.url} target="_blank" rel="noreferrer">Ler publicação</a>
        <button className="crm-primary" disabled={busy} onClick={() => void command(item.id)}>Criar análise</button>
        <a className="crm-secondary" href={signalHref("noticia-"+id)}>Abrir novidade</a></div>
      {others.length > 0 && <details><summary>{others.length} notícias relacionadas</summary>
        <ul>{others.map((related) => <li key={related.id}><a href={related.url} target="_blank" rel="noreferrer">{related.title}</a> · {related.source}</li>)}</ul>
      </details>}
    </article>)}
    {data && (page > 1 || data.next) && <div className="delivery-form">
      <button className="crm-secondary" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>Página {page}</span><button className="crm-secondary" disabled={!data.next || loading} onClick={() => setPage(page + 1)}>Próxima</button>
    </div>}
    {data?.history[0] && <section className="delivery-panel" aria-label="Situação das fontes">
      <h2>Situação das fontes</h2><p>Coleta automática a cada hora. Fontes com falha recebem uma nova tentativa dentro da hora.</p>
      <ul>{data.history[0].sources.map((source) => <li key={source.name}><strong>{source.name}</strong> · {source.ok ? `${source.amount} itens lidos` : source.error || "Indisponível"}
        {source.checkedAt && <> · {localTime.format(new Date(source.checkedAt))}</>}</li>)}</ul>
      <details><summary>Histórico de coleta</summary><ul>{data.history.map((run) =>
        <li key={run.started}>{localTime.format(new Date(run.started))} · {triggers[run.trigger]} · {run.sources.filter((source) => source.ok).length}/{run.sources.length} fontes disponíveis
          {run.attempted.length < run.sources.length && <> · Nova tentativa em {run.attempted.join(", ")}</>}</li>)}</ul></details>
    </section>}
  </WorkspaceShell>;
}
