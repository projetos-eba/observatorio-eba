"use client";
import { useState } from "react";
import { dateLabel } from "../crm/model";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { anomalyChecks, catalog, type Performance } from "./model";
import type { consult } from "./consultation";

type Answer = Awaited<ReturnType<typeof consult>>;
type Evidence = { company: string; source: string; name: string; first: string; last: string; days: number; value: number; currency: string };
const prompts = ["Quanto investimos?", "Compare as oportunidades com o período anterior", "Quais clientes tiveram mais sessões?", "O que verificar nas anomalias?"];
const number = (value: number, currency = "") => [currency, value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })].filter(Boolean).join(" ");

export function Copilot({ data, company, source, names }: { data: Performance; company: string; source: string; names: Map<string, string> }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function ask(text: string) {
    if (busy || !text.trim()) return;
    setBusy(true); setAnswer(undefined); setError(""); setQuestion(text);
    try {
      setAnswer(await writeWorkspace<Answer>("/api/performance/consulta", {
        question: text, from: data.from, through: data.through, company: company || undefined, source: source || undefined,
      }, "Não foi possível consultar as evidências."));
    } catch (problem) { setError(workspaceError(problem, "Não foi possível consultar as evidências.").message); }
    finally { setBusy(false); }
  }
  function link(row: Evidence) {
    const found = data.sources.find(s => s.id === row.source);
    const href = !row.source ? "/carteira?" + new URLSearchParams({ vista: "contas", conta: row.company }) :
      found?.provider === "meta_ads" ? "/integracoes?" + new URLSearchParams({ app: found.provider, recurso: found.resource }) : "#fonte-" + row.source;
    return <a href={href}>{row.name} · {dateLabel(row.first)} a {dateLabel(row.last)} · {row.days} dias</a>;
  }
  return <section className="delivery-panel" id="copiloto-performance">
    <h2>Copiloto com evidências</h2><p>As respostas usam o cliente, a fonte e as datas selecionados.</p>
    <div className="delivery-form">{prompts.map(p => <button key={p} type="button" className="crm-secondary" disabled={busy} onClick={() => void ask(p)}>{p}</button>)}</div>
    <form className="delivery-form" onSubmit={event => { event.preventDefault(); void ask(question); }}>
      <label>Pergunta<input type="search" required value={question} maxLength={180} onChange={event => setQuestion(event.target.value)} /></label>
      <button className="crm-primary" disabled={busy}>Consultar dados</button>
    </form>
    {busy && <p role="status">Consultando evidências…</p>}
    {error && <p role="alert">{error}</p>}
    {answer && <div aria-live="polite">
      {answer.kind === "unsupported" ? <p>Escolha um indicador do painel ou experimente uma das perguntas acima.</p> :
        <>
          <p>{dateLabel(answer.from)} a {dateLabel(answer.through)}</p>
          {answer.kind === "comparison" && <p>Comparação com {dateLabel(answer.previous.from)} a {dateLabel(answer.previous.through)}</p>}
          {answer.kind === "checks" ? <>
            <p>Os desvios indicam o que investigar. A causa depende da verificação na fonte.</p>
            {answer.rows.length ? <ul>{answer.rows.map(row => <li key={row.source+row.day+row.metric}>
              {names.get(row.company)} · {catalog[row.metric].name} · {dateLabel(row.day)} · observado {number(row.value)}, mediana {number(row.expected)} em {row.samples} dias equivalentes.
              {" "}{anomalyChecks[row.metric]} <a href={"#fonte-" + row.source}>Ver fonte</a>
            </li>)}</ul> : <p>{answer.compared?.length ? "Nenhum desvio sinalizado." : "Histórico insuficiente para avaliar desvios."}</p>}
          </> : answer.rows.length ? <><strong>{answer.label}</strong><ul>{answer.kind === "rank" ? answer.rows.map(r => <li key={r.id}>
            {names.get(r.company)} · {number(r.value,r.currency)} <ul>{r.evidence.map(e => <li key={e.source}>{link(e)}</li>)}</ul>
          </li>) : answer.rows.map(r => <li key={r.company+r.source}>
            {names.get(r.company)} · {number(r.value,r.currency)} · {link(r)}
            {answer.kind === "comparison" && (r.delta !== null ? " · variação " + number(r.delta,r.currency) :
              r.previous !== undefined ? " · anterior " + number(r.previous,r.currency) + " · cobertura parcial" : " · sem leitura anterior")}
          </li>)}</ul></> : <p>Sem leituras no período selecionado. Confira o período e o estado das fontes.</p>}
          {answer.kind === "comparison" && answer.previousOnly.length > 0 && <details><summary>Fontes com leitura apenas no período anterior</summary>
            <ul>{answer.previousOnly.map(row => <li key={row.company + row.source}>
              {names.get(row.company)} · {number(row.value, row.currency)} · {link(row)}
            </li>)}</ul>
          </details>}
        </>}
    </div>}
  </section>;
}
