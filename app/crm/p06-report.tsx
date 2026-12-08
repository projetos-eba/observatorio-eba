"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, BarChart3, CalendarDays, CircleAlert, Layers3, Target, Trophy } from "lucide-react";
import { type Deal, type State, dateLabel, offsetDay, today } from "./model";
import { configurableOrigins, conversionHealth, criteria, defaultGoals, toMoneyCents, transitions, type CommercialTemplate, type ConversionResult, type Goals } from "./p06-model";
import type { CommercialMenu } from "./p06-wizard";
import { dealName } from "./views";

type Report = {
  canManage: boolean; goal: Goals; versions: (Goals & { updated: string })[];
  counts: { entries: number; proposals: number; sales: number; contracted: number; unknown: number };
  metrics: (ConversionResult & { total: number })[];
};
const percent = (n: number | null) => n === null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const duration = (n: number | null) => n === null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " d";
const metrics = [
  { id: "entries", label: "Novas oportunidades", icon: Target },
  { id: "proposals", label: "Propostas apresentadas", icon: Layers3 },
  { id: "sales", label: "Vendas concluídas", icon: Trophy },
  { id: "contracted", label: "Valor pontual contratado", icon: BarChart3 },
] as const;
const outcomes = { advanced: "Avanço", lost: "Perda", pending: "Pendente", skipped: "Etapa pulada" };

function Evidence({ metric, index, page, setPage, state, open }: {
  metric: Report["metrics"][number]; index: number; page: number; setPage: (page: number) => void;
  state: State; open: (id: string, event: string) => void;
}) {
  const { from, to } = transitions[index];
  return <section className="p06-investigation" aria-labelledby="p06-investigation">
    <h3 id="p06-investigation"><CircleAlert /> {from} → {to}</h3>
    <p>{criteria[to]} {index === 2 ? "Confira apresentação, clareza dos entregáveis, retorno agendado e objeções recorrentes." : "Confira as evidências da etapa, o próximo retorno e os motivos de perda registrados."}</p>
    <ul className="p06-evidence">
      {metric.evidence.map(({ id, event, outcome, reason }) => {
        const d = state.deals.find((deal) => deal.id === id);
        return <li key={id}><span><b>{d ? dealName(state, d) : "Oportunidade"}</b><small>{outcomes[outcome]}{reason ? " · " + reason : ""}</small></span>
          <button className="operations-action crm-secondary" type="button" onClick={() => open(id, event)}>Abrir registro <ArrowRight size={15} /></button></li>;
      })}
    </ul>
    {!metric.total && <p>Nenhuma oportunidade comprovada neste recorte.</p>}
    {metric.total > 20 && <div className="p06-inline"><button className="crm-secondary" disabled={!page} type="button" onClick={() => setPage(page - 1)}>Anterior</button>
      <button className="crm-secondary" type="button" disabled={(page + 1) * 20 >= metric.total} onClick={() => setPage(page + 1)}>Próxima página</button></div>}
  </section>;
}

async function saveConfig(action: "goals" | "template", value: Goals | CommercialTemplate) {
  const response = await fetch("/api/crm/p06", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, value }) });
  const data = await response.json() as { version?: number; error?: string };
  if (!response.ok) throw Error(data.error || "Não foi possível gravar a configuração.");
  return data.version ?? 0;
}
function GoalEditor({ result, from, end, origin, reload }: { result: Report; from: string; end: string; origin: string; reload: () => void }) {
  const exact = result.versions.find((version) => version.origin === origin && version.from === from && version.end === end);
  const [goal, setGoal] = useState<Goals>(() => exact ? {
    origin: exact.origin, from: exact.from, end: exact.end, version: exact.version, rates: exact.rates, idleDays: exact.idleDays,
    entries: exact.entries, proposals: exact.proposals, sales: exact.sales, contracted: exact.contracted,
  } : { ...defaultGoals(from, end), origin: origin as Goals["origin"], rates: result.goal.rates, idleDays: result.goal.idleDays });
  const [cash, setCash] = useState(() => goal.contracted == null ? "" : (goal.contracted / 100).toFixed(2).replace(".", ","));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const updateRate = (index: number, key: "target" | "critical", value: number) => setGoal({
    ...goal, rates: goal.rates.map((row, i) => i !== index ? row : key === "target"
      ? { target: value, critical: Math.min(row.critical, value) }
      : { target: row.target, critical: value }),
  });
  return <form className="p06-panel p06-stack p06-goals" data-eba-surface="soft-light" onSubmit={async (event) => {
    event.preventDefault();
    const contracted = toMoneyCents(cash);
    if (Number.isNaN(contracted)) { setMessage("Confira o valor da meta comercial."); return; }
    setBusy(true);
    setMessage("");
    try {
      const version = await saveConfig("goals", { ...goal, contracted });
      setGoal({ ...goal, contracted, version });
      setMessage("Metas salvas.");
      reload();
    } catch (problem) { setMessage(problem instanceof Error ? problem.message : "Falha ao salvar."); }
    finally { setBusy(false); }
  }}>
    <h3><Target /> Metas e critérios</h3>
    <p>{dateLabel(from)} a {dateLabel(end)} · {origin || "Todas as origens"}</p>
    <fieldset className="p06-step" disabled={!result.canManage || busy}>
      {goal.rates.map((rate, index) => <div className="p06-target" key={index}>
        <strong>{transitions[index].from} → {transitions[index].to}{index === transitions.length - 1 ? " · Geral" : ""}</strong>
        <label>Meta (%) <input type="number" min={0} max={100} value={rate.target} onChange={(event) => updateRate(index, "target", +event.target.value)} />
          <input type="range" aria-label={"Ajustar meta de " + transitions[index].from + " para " + transitions[index].to}
            min={0} max={100} value={rate.target} onChange={(event) => updateRate(index, "target", +event.target.value)} /></label>
        <label>Limite crítico (%) <input type="number" min={0} max={rate.target} value={rate.critical} onChange={(event) => updateRate(index, "critical", +event.target.value)} /></label>
      </div>)}
      <details className="p06-disclosure"><summary>Outras metas comerciais</summary><div className="p06-grid">
        <label>Estagnação após (dias) <input type="number" min={1} max={365} required value={goal.idleDays} onChange={(e) => setGoal({ ...goal, idleDays: +e.target.value })} /></label>
        {metrics.filter(({ id }) => id !== "contracted").map(({ id, label }) => <label key={id}>{label} <input type="number" min={0} max={99999} value={goal[id] ?? ""}
          onChange={(event) => setGoal({ ...goal, [id]: event.target.value === "" ? null : +event.target.value })} /></label>)}
        <label>Valor pontual contratado (R$) <input inputMode="decimal" maxLength={16} value={cash} onChange={(e) => setCash(e.target.value)} /></label>
      </div></details>
      {result.canManage && <button className="crm-primary" disabled={busy}>Salvar metas</button>}
    </fieldset>
    {message && <p role="status">{message}</p>}
    <details className="p06-disclosure"><summary>Critérios para avançar</summary>
      <dl>{Object.entries(criteria).map(([stage, criterion]) => <div key={stage}><dt>{stage}</dt><dd>{criterion}</dd></div>)}</dl>
    </details>
    <details className="p06-disclosure"><summary>Histórico de metas</summary>
      {result.versions.length ? <ul>{result.versions.map((value) => <li key={[value.origin, value.from, value.end, value.version].join("/")}>
        Versão {value.version} · {value.origin || "Todas as origens"} · {dateLabel(value.from)} a {dateLabel(value.end)} · {value.rates.map((rate) => rate.target + "%").join(" · ")}
      </li>)}</ul> : <p>Estão em uso as referências iniciais do HUB.</p>}
    </details>
  </form>;
}

type ReportQuery = { from: string; end: string; origin?: string; selected?: number; page?: number };

export function monthBounds(day: string) {
  const from = day.slice(0, 7) + "-01";
  const next = new Date(from + "T12:00:00Z");
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { from, end: offsetDay(next.toISOString().slice(0, 10), -1) };
}

export function useCommercialReport({ from, end, origin = "", selected = -1, page = 0 }: ReportQuery, revision: string, enabled = true) {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<{ key: string; report?: Report; error?: string }>();
  const valid = !!from && !!end && from <= end;
  const key = new URLSearchParams({ funil: "", inicio: from, fim: end, origem: origin, transicao: String(selected), pagina: String(page) }).toString();
  useEffect(() => {
    if (!enabled || !valid) return;
    const abort = new AbortController();
    fetch("/api/crm/p06?" + key, { signal: abort.signal }).then(async (res) => {
      const body = await res.json() as Report & { error?: string };
      if (!res.ok) throw Error(body.error || "Não foi possível carregar os indicadores.");
      if (!abort.signal.aborted) setData({ key, report: body });
    }).catch((problem: Error) => {
      if (!abort.signal.aborted) setData({ key, error: problem.message });
    });
    return () => abort.abort();
  }, [key, valid, enabled, attempt, revision]);
  const current = enabled && data?.key === key ? data : undefined;
  return { report: current?.report, error: valid ? current?.error : "Selecione um período válido.", retry: () => setAttempt((value) => value + 1) };
}

function ReportFilters({ value, update, short = false, month }: {
  value: Required<Pick<ReportQuery, "from" | "end" | "origin">>;
  update: (value: Required<Pick<ReportQuery, "from" | "end" | "origin">>) => void;
  short?: boolean;
  month?: string;
}) {
  const range = monthBounds(month || today());
  const preset = value.from === range.from && value.end === range.end ? "mes" :
    value.from === offsetDay(today(), -89) && value.end === today() ? "90" : "personalizado";
  return <div className={"p06-report-filter" + (short ? " p06-report-filter-compact" : "")}>
    {short && <label>Período do histórico <select value={preset} onChange={(event) => {
      if (event.target.value === "mes") update({ ...value, ...range });
      if (event.target.value === "90") update({ ...value, from: offsetDay(today(), -89), end: today() });
    }}>
      <option value="90">Últimos 90 dias</option>
      <option value="mes">Mês selecionado</option>
      {preset === "personalizado" && <option value="personalizado">Personalizado</option>}
    </select></label>}
    {short ? <details className="p06-disclosure p06-report-dates"><summary>Filtros do histórico</summary>
      <label>Origem histórica <select value={value.origin} onChange={(event) => update({ ...value, origin: event.target.value })}>
        {configurableOrigins.map((origin) => <option key={origin} value={origin}>{origin || "Todas as origens"}</option>)}
      </select></label>
      <label>De <input type="date" value={value.from} max={value.end} onChange={(event) => update({ ...value, from: event.target.value })} /></label>
      <label>Até <input type="date" value={value.end} min={value.from} onChange={(event) => update({ ...value, end: event.target.value })} /></label>
    </details> : <>
      <label>Origem <select value={value.origin} onChange={(event) => update({ ...value, origin: event.target.value })}>
        {configurableOrigins.map((origin) => <option key={origin} value={origin}>{origin || "Todas as origens"}</option>)}
      </select></label>
      <label>De <input type="date" value={value.from} max={value.end} onChange={(event) => update({ ...value, from: event.target.value })} /></label>
      <label>Até <input type="date" value={value.end} min={value.from} onChange={(event) => update({ ...value, end: event.target.value })} /></label>
    </>}
  </div>;
}

function ReportStatus({ error, retry }: { error?: string; retry: () => void }) {
  return error ? <p role="alert">{error} <button type="button" className="crm-secondary" onClick={retry}>Tentar novamente</button></p> :
    <p role="status">Carregando indicadores…</p>;
}

export function FunnelAnalysis({ state, revision, open, month, returns, delayed }: {
  state: State; revision: string; open: (id: string, event: string) => void; month?: string;
  returns: ReactNode; delayed: { deal: Deal; age: number }[];
}) {
  const [value, setValue] = useState(() => ({ ...(month ? monthBounds(month) : { from: offsetDay(today(), -89), end: today() }), origin: "" }));
  const [selected, setSelected] = useState(-1);
  const [page, setPage] = useState(0);
  const evidenceHeading = useRef<HTMLHeadingElement>(null);
  const { report, error, retry } = useCommercialReport(value, revision);
  const evidence = useCommercialReport({ ...value, selected, page }, revision, selected >= 0);
  const alerts = report?.metrics.flatMap((item, index) => {
    const health = conversionHealth(item, report.goal.rates[index]);
    return health === "Atenção" || health === "Crítico" ? [{ item, index, health }] : [];
  }) ?? [];
  function investigate(index: number) {
    setSelected(index);
    setPage(0);
    requestAnimationFrame(() => evidenceHeading.current?.focus());
  }
  return <aside className="p06-analysis p06-stack">
    <section id="crm-health" tabIndex={-1} className="p06-panel p06-stack" data-eba-surface="soft-light">
      <h3><BarChart3 /> Saúde do funil</h3>
      <ReportFilters value={value} update={(next) => { setValue(next); setSelected(-1); setPage(0); }} short month={month} />
      {report ? <>
        <p className="p06-period-caption">{dateLabel(value.from)} a {dateLabel(value.end)} · {value.origin || "Todas as origens"}</p>
        <div className="p06-health-rates">
          {report.metrics.map((item, index) => {
            const goal = report.goal.rates[index], health = conversionHealth(item, goal);
            const label = index === transitions.length - 1 ? "Conversão geral" : transitions[index].from + " → " + transitions[index].to;
            return <button type="button" className="p06-health-rate" key={index} aria-pressed={selected === index} data-health={health} onClick={() => investigate(index)}>
              <span>{label}</span><b>{percent(item.rate)}</b>
              <span className="p06-meter" aria-hidden="true"><i style={{ width: Math.min(100, item.rate ?? 0) + "%" }} /></span>
              <small>{item.advanced + item.lost} desfechos · meta {goal.target}%</small>
              <small className="p06-health-label">{health}</small>
            </button>;
          })}
        </div>
        <details className="p06-disclosure"><summary>Desempenho por etapa</summary>
          <div className="p06-table-scroll" tabIndex={0} role="region" aria-label="Tabela de desempenho"><table className="p06-table"><thead><tr><th>Transição</th><th>Avanços</th><th>Perdas</th><th>Pendências</th><th>Saltos</th><th>Média</th><th>Mediana</th></tr></thead>
            <tbody>{report.metrics.map((item, index) => <tr key={index}><th scope="row">{transitions[index].from} → {transitions[index].to}</th>
              <td>{item.advanced}</td><td>{item.lost}</td><td>{item.pending}</td><td>{item.skipped}</td><td>{duration(item.average)}</td><td>{duration(item.median)}</td></tr>)}</tbody>
          </table></div>
          {!!report.counts.unknown && <p>{report.counts.unknown} oportunidades visíveis têm histórico de entrada incompleto.</p>}
        </details>
      </> : <ReportStatus error={error} retry={retry} />}
    </section>
    <section className="p06-panel" data-eba-surface="soft-light">
      <h3><CircleAlert /> Alertas de gargalo</h3>
      <ul className="p06-alerts">
        {alerts.map(({ index, item, health }) => <li key={index}>
          <button type="button" className="p06-list-button" onClick={() => investigate(index)}>
            <strong>{transitions[index].from} → {transitions[index].to}</strong>
            <small>{health} · {percent(item.rate)} de conversão · {item.advanced + item.lost} desfechos</small>
          </button>
        </li>)}
        {delayed.slice(0, 3).map(({ deal, age }) => <li key={deal.id}>
          <button type="button" className="p06-list-button" onClick={() => open(deal.id, "")}>
            <strong>{dealName(state, deal)}</strong><small>{age} dias em {deal.stage}</small>
          </button>
        </li>)}
      </ul>
      {report && !alerts.length && !delayed.length && <p>Nenhum alerta para este recorte.</p>}
      {!report && !delayed.length && <p>{error ? "Indicadores indisponíveis." : "Calculando os alertas…"}</p>}
    </section>
    {selected >= 0 && <section className="p06-panel p06-stack" data-eba-surface="soft-light">
      <div className="p06-panel-heading"><h3 tabIndex={-1} ref={evidenceHeading}>Evidências da conversão</h3>
        <button type="button" className="operation-action" onClick={() => {
          setSelected(-1);
          document.getElementById("crm-health")?.focus();
        }}>Fechar evidências</button></div>
      {evidence.report ? <Evidence metric={evidence.report.metrics[selected]} index={selected} page={page} setPage={setPage} state={state} open={open} /> :
        <ReportStatus error={evidence.error} retry={evidence.retry} />}
    </section>}
    {returns}
  </aside>;
}

export function CommercialSettings({ menu, refresh, revision }: { menu?: CommercialMenu; refresh: () => void; revision: string }) {
  const [tab, setTab] = useState<"models" | "goals">("models");
  return <div className="p06-stack p06-config">
    <div className="crm-switch" role="group" aria-label="Configuração comercial">
      <button type="button" aria-pressed={tab === "models"} onClick={() => setTab("models")}>Modelos de proposta</button>
      <button type="button" aria-pressed={tab === "goals"} onClick={() => setTab("goals")}>Metas e critérios</button>
    </div>
    {tab === "models" ? <TemplatesPanel menu={menu} refresh={refresh} /> : <GoalsPanel revision={revision} />}
  </div>;
}

function GoalsPanel({ revision }: { revision: string }) {
  const [value, setValue] = useState(() => ({ ...monthBounds(today()), origin: "" }));
  const { report, error, retry } = useCommercialReport(value, revision);
  return <div className="p06-stack">
    <section className="p06-panel p06-stack" data-eba-surface="soft-light"><h3><CalendarDays /> Período e origem</h3>
      <ReportFilters value={value} update={setValue} />
    </section>
    {report ? <GoalEditor key={[value.from, value.end, value.origin].join("/")} result={report} {...value} reload={retry} /> :
      <ReportStatus error={error} retry={retry} />}
  </div>;
}

function TemplatesPanel({ menu, refresh }: { menu?: CommercialMenu; refresh: () => void }) {
  const [scope, setScope] = useState("");
  const [editing, setEditing] = useState<CommercialTemplate>();
  const [published, setPublished] = useState<CommercialTemplate>();
  const [labels, setLabels] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const catalog = menu?.templates.find((item) => item.scope === scope) ?? menu?.templates[0];
  const current = published && catalog && published.scope === catalog.scope && published.version > catalog.version ? published : catalog;
  if (!menu || !current) return <p role="status">Carregando modelos…</p>;
  return <section className="p06-panel p06-stack" data-eba-surface="soft-light">
    <div className="p06-panel-heading"><h3><Layers3 /> Modelos de proposta</h3>
      {menu.canManage && !editing && <button type="button" className="crm-secondary" onClick={() => {
        setEditing(current); setLabels(current.labels.join("\n")); setMessage("");
      }}>Editar modelo</button>}</div>
    <label>Serviço ou escopo <select value={current.scope} disabled={busy || !!editing} onChange={(event) => {
      setScope(event.target.value); setMessage("");
    }}>{menu.templates.map((item) => <option key={item.scope}>{item.scope}</option>)}</select></label>
    <span className="p06-tag">{current.version ? "Versão " + current.version : "Modelo inicial"}</span>
    {!editing ? <div className="p06-template-summary">
      <h4>Entregáveis padrão</h4>
      {current.labels.length ? <ul>{current.labels.map((label, index) => <li key={index}>{label}</li>)}</ul> : <p>Nenhum entregável configurado para este serviço.</p>}
      {current.model ? <a className="operation-action" href={current.model} target="_blank" rel="noreferrer">Abrir modelo vigente <ArrowRight size={16} /></a> : <p>Modelo do Canva a configurar.</p>}
    </div> : <form className="p06-stack" onSubmit={async (event) => {
      event.preventDefault();
      setBusy(true);
      setMessage("");
      try {
        const next = { ...editing, labels: labels.split("\n").map((line) => line.trim()).filter(Boolean) };
        const version = await saveConfig("template", next);
        setPublished({ ...next, version });
        setEditing(undefined);
        setMessage("Nova versão publicada para as próximas propostas.");
        refresh();
      } catch (problem) { setMessage(problem instanceof Error ? problem.message : "Falha ao publicar."); }
      finally { setBusy(false); }
    }}>
      <fieldset className="p06-step" disabled={busy}>
        <label>Entregáveis padrão, um por linha <textarea rows={6} maxLength={5800} value={labels} onChange={(event) => setLabels(event.target.value)} /></label>
        <label>Link do modelo do Canva <input type="url" value={editing.model} onChange={(event) => setEditing({ ...editing, model: event.target.value })} /></label>
        <label>Imagem de prévia (URL HTTPS) <input type="url" value={editing.preview} onChange={(event) => setEditing({ ...editing, preview: event.target.value })} /></label>
        <div className="p06-inline"><button type="button" className="crm-secondary" onClick={() => { setEditing(undefined); setMessage(""); }}>Cancelar edição</button>
          <button className="crm-primary">Publicar versão</button></div>
      </fieldset>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}
