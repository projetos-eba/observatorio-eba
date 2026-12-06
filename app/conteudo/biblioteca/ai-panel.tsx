"use client";
import { useEffect, useState } from "react";
import {
  json,
  timeLabel,
  type Analysis,
  type EditorialSeed,
  type Selection,
  type Proposal,
} from "./model";
import { path, useData, type Detail } from "./client";
type Jobs = {
  providers: string[];
  jobs: {
    id: string;
    provider: string;
    state: string;
    operation: string;
    material: string;
  }[];
};
type Job = {
  id: string;
  state: string;
  provider: string;
  charged: number;
  refs: { id: string; version: number }[];
  output: (Analysis & { message?: string }) | null;
};
const statuses: Record<string, string> = {
  queued: "Na fila",
  preparing: "Preparando os trechos",
  running: "Analisando",
  done: "Pronta para revisão",
  failed: "Falhou",
  review: "Aguardando conferência de consumo",
  closed: "Consumo conferido",
};
export function AiPanel({
  brand,
  refs,
  operation,
  apply,
  visit,
  readOnly = false,
}: {
  brand: string;
  refs: Selection;
  operation: "analisar" | "combinar";
  readOnly?: boolean;
  apply: (p: EditorialSeed) => void;
  visit: (id: string, version: number, second?: number, page?: number) => void;
}) {
  const [provider, setProvider] = useState("openai"),
    [question, setQuestion] = useState(""),
    [start, setStart] = useState(0),
    [end, setEnd] = useState(60),
    [firstPage, setFirst] = useState(1),
    [lastPage, setLast] = useState(5);
  const [quote, setQuote] = useState<{
      key: string;
      reserved: number;
      enabled: boolean;
      cached: boolean;
      model: string;
    }>(),
    [job, setJob] = useState(
      () => new URLSearchParams(window.location.search).get("analise") || "",
    ),
    [tick, setTick] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const api = path(brand, {}, "/ia");
  const history = useData<Jobs>(
    api +
      (refs.length === 1 ? "&material=" + encodeURIComponent(refs[0].id) : ""),
    tick,
  );
  const current = useData<Job>(job ? api + "&id=" + job : "", tick);
  const state = current.data?.state;
  useEffect(() => {
    if (!job || ["done", "failed", "review", "closed"].includes(state || ""))
      return;
    const id = setInterval(() => setTick((n) => n + 1), 3500);
    return () => clearInterval(id);
  }, [job, state]);
  const input = {
      operation,
      provider,
      question,
      refs: refs.map(({ id, version }) => ({ id, version })),
      start,
      end,
      firstPage,
      lastPage,
    },
    key = JSON.stringify(input);
  async function run(confirmed: boolean) {
    if (readOnly) return;
    setBusy(true);
    setError("");
    try {
      if (!confirmed) {
        const estimate = await json<Omit<NonNullable<typeof quote>, "key">>(
          api,
          { action: "estimar", input },
        );
        setQuote({ ...estimate, key });
      } else {
        const result = await json<{ id: string }>(api, {
          action: "executar",
          input,
        });
        setJob(result.id);
        setQuote(undefined);
        setTick((n) => n + 1);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const out = current.data?.output;
  const displayRefs = refs.map((x) => x.title).join(", ");
  async function applyProposal(p: Proposal) {
    try {
      const selected = await Promise.all(
        (current.data?.refs || []).map(
          async (r) =>
            (
              await json<Detail>(
                path(brand, { id: r.id, versao: String(r.version) }),
              )
            ).item,
        ),
      );
      apply({
        refs: selected,
        proposal: p,
        origin: {
          job: current.data!.id,
          index: current.data!.output!.proposals.indexOf(p),
        },
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function citation(id: string) {
    const e = out?.evidence?.[id];
    return (
      e && (
        <button
          type="button"
          className="link-action"
          key={id}
          onClick={() => visit(e.id, e.version, e.second, e.page)}
        >
          {e.id}
          {e.page
            ? " · p. " + e.page
            : e.second !== undefined
              ? " · " + timeLabel(e.second)
              : ""}{" "}
          · {e.text.slice(0, 70)}
        </button>
      )
    );
  }
  return (
    <section className="hub-panel bc-form">
      <h3>
        {readOnly ? "Histórico de análises" : operation === "analisar" ? "Analisar com IA" : "Combinar com IA"}
      </h3>
      {!readOnly && <>
      <div className="bc-fields">
        <label>
          Provedor
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
          >
            <option value="openai">OpenAI</option>
            <option value="claude">Claude</option>
          </select>
        </label>
        {operation === "analisar" && refs[0]?.kind === "Vídeo" && (
          <>
            <label>
              Início em segundos
              <input
                type="number"
                value={start}
                min={0}
                onChange={(e) => setStart(+e.target.value)}
              />
            </label>
            <label>
              Fim em segundos
              <input
                type="number"
                value={end}
                min={1}
                onChange={(e) => setEnd(+e.target.value)}
              />
            </label>
          </>
        )}
        {operation === "analisar" && refs[0]?.kind === "PDF" && (
          <>
            <label>
              Primeira página
              <input
                type="number"
                min={1}
                value={firstPage}
                onChange={(e) => setFirst(+e.target.value)}
              />
            </label>
            <label>
              Última página
              <input
                type="number"
                min={1}
                value={lastPage}
                onChange={(e) => setLast(+e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      <label>
        O que você quer comunicar?
        <textarea
          rows={2}
          value={question}
          maxLength={1000}
          onChange={(e) => setQuestion(e.target.value)}
        />
      </label>
      {quote?.key === key ? (
        <>
          <p>
            {quote.model} · {displayRefs} ·{" "}
            {quote.cached
              ? "Análise disponível no histórico"
              : "Reserva máxima de US$ " + (quote.reserved / 100).toFixed(2)}
            . O provedor recebe os trechos selecionados e o contexto editorial.
          </p>
          {quote.enabled || quote.cached ? (
            <button
              type="button"
              className="crm-primary"
              disabled={busy}
              onClick={() => void run(true)}
            >
              {quote.cached ? "Abrir análise" : "Confirmar análise"}
            </button>
          ) : (
            <p>Provedor desativado. Configure a API em Integrações.</p>
          )}
        </>
      ) : (
        <button
          type="button"
          className="crm-secondary"
          disabled={!refs.length || busy}
          onClick={() => void run(false)}
        >
          Ver estimativa
        </button>
      )}
      </>}
      {history.data?.jobs.length ? (
        <label>
          Histórico
          <select value={job} onChange={(e) => setJob(e.target.value)}>
            <option value="">Escolher análise</option>
            {history.data.jobs.map((j) => (
              <option value={j.id} key={j.id}>
                {j.operation} · {j.provider} · {statuses[j.state]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {current.data && (
        <p role="status">
          {statuses[current.data.state]}
          {current.data.state === "done"
            ? " · US$ " + (current.data.charged / 100).toFixed(2)
            : ""}
        </p>
      )}
      {out?.message && <p>{out.message}</p>}
      {out?.summary && (
        <>
          <h4>Leitura do material</h4>
          <p>{out.summary}</p>
          {out.observations.map((o, i) => (
            <div key={i}>
              <p>{o.text}</p>
              {citation(o.citation)}
            </div>
          ))}
          {out.limits && <p>{out.limits}</p>}
          {out.proposals.map((p, i) => (
            <article key={i} className="bc-proposal">
              <h4>{p.title}</h4>
              <p>{p.angle}</p>
              <p>
                <b>Gancho</b> · {p.hook}
              </p>
              <p>
                <b>Demonstração</b> · {p.demonstration}
              </p>
              <p>{p.reason}</p>
              <p>
                {p.audience} · {p.format} · {p.cta} · {p.metric}
              </p>
              {p.citations.map(citation)}
              {!readOnly && <button
                type="button"
                className="crm-primary"
                onClick={() => void applyProposal(p)}
              >
                Revisar no briefing
              </button>}
            </article>
          ))}
        </>
      )}
      {(error || current.error || history.error) && (
        <p role="alert">{error || current.error || history.error}</p>
      )}
    </section>
  );
}
export function ReadyAnalyses({ brand }: { brand: string }) {
  const result = useData<Jobs>(path(brand, {}, "/ia"));
  const jobs = result.data?.jobs.filter((j) => j.state === "done").slice(0, 3);
  return jobs?.length ? (
    <section className="hub-panel">
      <h3>Análises para consultar</h3>
      {jobs.map((j) => (
        <a
          key={j.id}
          className="link-action"
          href={
            "/conteudo?" +
            new URLSearchParams({
              marca: brand,
              vista: "biblioteca",
              id: j.material,
              analise: j.id,
            })
          }
        >
          {j.operation} · {j.provider}
        </a>
      ))}
    </section>
  ) : null;
}
