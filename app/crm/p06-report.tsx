"use client";

import { useEffect, useState } from "react";
import { ArrowRight, BarChart3, CalendarDays, CircleAlert, Filter, Layers3, Target, Trophy } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { type Deal, type State, dateLabel, money, offsetDay, today } from "./model";
import { configurableOrigins, conversionHealth, criteria, defaultGoals, originGroup, toMoneyCents, transitions, type CommercialTemplate, type ConversionResult, type Goals } from "./p06-model";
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

function MetricCards({ result }: { result: Report }) {
  return <div className="p06-metrics">
    {metrics.map(({ id, label, icon: Icon }) => <article className="p06-panel p06-metric" key={id}>
      <Icon aria-hidden="true" /><div><span>{label}</span><strong>{id === "contracted" ? money(result.counts[id]) : result.counts[id]}</strong>
        {result.goal[id] != null && <small>Meta {id === "contracted" ? money(result.goal[id]) : result.goal[id]}</small>}</div>
    </article>)}
  </div>;
}
function Evidence({ metric, index, page, setPage, state, open }: {
  metric: Report["metrics"][number]; index: number; page: number; setPage: (page: number) => void;
  state: State; open: (id: string, event: string) => void;
}) {
  const { from, to } = transitions[index];
  return <section className="p06-panel p06-investigation" aria-labelledby="p06-investigation">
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
  return <form className="p06-panel p06-stack p06-goals" onSubmit={async (event) => {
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
    <p>Período de {dateLabel(from)} até {dateLabel(end)} · {origin || "Todas as origens"}</p>
    <fieldset className="p06-step" disabled={!result.canManage || busy}>
      {goal.rates.map((rate, index) => <div className="p06-target" key={index}>
        <strong>{transitions[index].from} → {transitions[index].to}{index === transitions.length - 1 ? " · Geral" : ""}</strong>
        <label>Meta (%) <input type="range" aria-label={"Meta " + transitions[index].to} min="0" max="100" value={rate.target} onChange={(event) => updateRate(index, "target", +event.target.value)} /></label>
        <label>Meta (%) <input type="number" min={0} max={100} value={rate.target} onChange={(event) => updateRate(index, "target", +event.target.value)} /></label>
        <label>Limite crítico (%) <input type="number" min={0} max={rate.target} value={rate.critical} onChange={(event) => updateRate(index, "critical", +event.target.value)} /></label>
      </div>)}
      <div className="p06-grid">
        <label>Estagnação após (dias) <input type="number" min={1} max={365} required value={goal.idleDays} onChange={(e) => setGoal({ ...goal, idleDays: +e.target.value })} /></label>
        {metrics.filter(({ id }) => id !== "contracted").map(({ id, label }) => <label key={id}>{label} <input type="number" min={0} max={99999} value={goal[id] ?? ""}
          onChange={(event) => setGoal({ ...goal, [id]: event.target.value === "" ? null : +event.target.value })} /></label>)}
        <label>Valor pontual contratado (R$) <input inputMode="decimal" maxLength={16} value={cash} onChange={(e) => setCash(e.target.value)} /></label>
      </div>
      {result.canManage && <button className="crm-primary" disabled={busy}>Salvar metas</button>}
    </fieldset>
    {message && <p role="status">{message}</p>}
    <details className="p06-disclosure"><summary>Histórico de metas</summary>
      {result.versions.length ? <ul>{result.versions.map((value) => <li key={[value.origin, value.from, value.end, value.version].join("/")}>
        Versão {value.version} · {value.origin || "Todas as origens"} · {dateLabel(value.from)} a {dateLabel(value.end)} · {value.rates.map((rate) => rate.target + "%").join(" · ")}
      </li>)}</ul> : <p>Estão em uso as referências iniciais do HUB.</p>}
    </details>
  </form>;
}

export function CommercialReport({ state, settings, open, revision }: {
  state: State; settings?: boolean; open: (id: string, activity: string) => void; revision: string;
}) {
  const [from, setFrom] = useState(() => offsetDay(today(), -89));
  const [end, setEnd] = useState(today);
  const [origin, setOrigin] = useState("");
  const [selected, setSelected] = useState(-1);
  const [page, setPage] = useState(0);
  const [attempt, retry] = useState(0);
  const [data, setData] = useState<{ key: string; report?: Report; error?: string }>();
  const key = new URLSearchParams({ funil: "", inicio: from, fim: end, origem: origin, transicao: String(selected), pagina: String(page) }).toString();
  const canEdit = state.admin;
  const knownData = data?.key === key ? data : undefined;
  const report = knownData?.report ?? (data?.report && selected >= 0 ? data.report : undefined);
  useEffect(() => {
    const abort = new AbortController();
    if (!from || !end || from > end) return;
    fetch("/api/crm/p06?" + key, { signal: abort.signal }).then(async (res) => {
      const body = await res.json() as Report & { error?: string };
      if (!res.ok) throw Error(body.error || "Não foi possível ler o funil.");
      setData({ key, report: body });
    }).catch((problem: Error) => {
      if (!abort.signal.aborted) setData({ key, error: problem.message });
    });
    return () => abort.abort();
  }, [key, from, end, attempt, revision]);
  const metric = report?.metrics[selected];
  function pick(index: number) { setSelected(index === selected ? -1 : index); setPage(0); }
  return <div className="p06-stack p06-report">
    <div className="p06-report-filter">
      <CalendarDays aria-hidden="true" />
      <label>De <input type="date" value={from} max={end} onChange={(e) => { setFrom(e.target.value); pick(-1); }} /></label>
      <label>Até <input type="date" value={end} min={from} onChange={(e) => { setEnd(e.target.value); pick(-1); }} /></label>
      <label>Origem <select value={origin} onChange={(e) => { setOrigin(e.target.value); pick(-1); }}>
        {configurableOrigins.map((item) => <option value={item} key={item}>{item || "Todas as origens"}</option>)}</select></label>
    </div>
    {knownData?.error ? <p role="alert">{knownData.error} <button className="crm-secondary" onClick={() => retry(attempt + 1)}>Tentar novamente</button></p> :
      !from || !end || from > end ? <p role="alert">Selecione um período válido.</p> : !report ? <p role="status">Calculando conversões…</p> : <>
        <MetricCards result={report} />
        {settings ? <GoalEditor key={[from, end, origin, canEdit].join("/")} result={report} from={from} end={end} origin={origin} reload={() => retry(attempt + 1)} /> : <>
          <div className="p06-split">
            <AccentSurface tone="quiet" className="p06-panel p06-funnel">
              <h3><Filter /> Funil histórico</h3><p>Entradas comprovadas na etapa durante o período.</p>
              {report.metrics.slice(0, -1).map((item, index) => <button className="p06-slice" key={transitions[index].from} type="button" aria-pressed={selected === index} onClick={() => pick(index)}>
                <span>{transitions[index].from}</span><b>{item.total}</b></button>)}
            </AccentSurface>
            <section className="p06-panel p06-stack"><h3><Target /> Conversão por etapa</h3>
              {report.metrics.map((item, index) => {
                const goal = report.goal.rates[index], health = conversionHealth(item, goal);
                return <button type="button" className="p06-rate" key={index} aria-pressed={selected === index} onClick={() => pick(index)}>
                  <span><strong>{index === transitions.length - 1 ? "Conversão geral" : transitions[index].from + " → " + transitions[index].to}</strong>
                    <small>{item.advanced} avanços / {item.advanced + item.lost} desfechos · meta {goal.target}%</small></span>
                  <span><b>{percent(item.rate)}</b><small data-health={health}>{health}</small></span>
                </button>;
              })}
            </section>
          </div>
          {metric && knownData?.report ? <Evidence metric={metric} index={selected} page={page} setPage={setPage} state={state} open={open} /> :
            selected >= 0 ? <p role="status">Carregando registros da etapa…</p> : null}
          <section className="p06-panel"><h3><BarChart3 /> Desempenho por etapa</h3>
            <div className="p06-table-scroll"><table className="p06-table"><thead><tr><th>Transição</th><th>Avanços</th><th>Perdas</th><th>Pendências</th><th>Saltos</th><th>Média</th><th>Mediana</th></tr></thead>
              <tbody>{report.metrics.map((item, index) => <tr key={index}><th scope="row">{transitions[index].from} → {transitions[index].to}</th>
                <td>{item.advanced}</td><td>{item.lost}</td><td>{item.pending}</td><td>{item.skipped}</td><td>{duration(item.average)}</td><td>{duration(item.median)}</td>
              </tr>)}</tbody></table></div>
            {!!report.counts.unknown && <p>{report.counts.unknown} oportunidades visíveis têm histórico de entrada incompleto.</p>}
          </section>
        </>}
      </>}
  </div>;
}

export function TemplatesPanel({ menu, refresh }: { menu?: CommercialMenu; refresh: () => void }) {
  const [scope, setScope] = useState("");
  const [editing, setEditing] = useState<CommercialTemplate>();
  const [labels, setLabels] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const current = editing ?? menu?.templates.find((item) => item.scope === scope) ?? menu?.templates[0];
  function select(value: string) {
    const template = menu?.templates.find((item) => item.scope === value);
    setScope(value);
    setEditing(template);
    setLabels(template?.labels.join("\n") ?? "");
    setMessage("");
  }
  if (!menu || !current) return <p role="status">Carregando templates…</p>;
  return <section className="p06-panel p06-stack">
    <h3><Layers3 /> Modelos de proposta</h3>
    <p className="p06-help">Cada oportunidade guarda a versão aplicada. Atualizações valem para as próximas propostas.</p>
    <label>Serviço ou escopo <select value={scope || current.scope} onChange={(event) => select(event.target.value)}>
      {menu.templates.map((item) => <option key={item.scope}>{item.scope}</option>)}</select></label>
    <form className="p06-stack" onSubmit={async (event) => {
      event.preventDefault();
      setBusy(true);
      setMessage("");
      try {
        const next = { ...current, labels: (editing ? labels : current.labels.join("\n")).split("\n").map((line) => line.trim()).filter(Boolean) };
        const version = await saveConfig("template", next);
        setEditing({ ...next, version });
        setLabels(next.labels.join("\n"));
        setMessage("Nova versão publicada.");
        refresh();
      } catch (problem) { setMessage(problem instanceof Error ? problem.message : "Falha ao publicar."); }
      finally { setBusy(false); }
    }}>
      <fieldset className="p06-step" disabled={!menu.canManage || busy}>
        <label>Entregáveis padrão, um por linha <textarea rows={6} maxLength={5800} value={editing ? labels : current.labels.join("\n")} onChange={(event) => {
          if (!editing) setEditing(current);
          setLabels(event.target.value);
        }} /></label>
        <label>Link do modelo do Canva <input type="url" value={current.model} onChange={(event) => {
          if (!editing) setLabels(current.labels.join("\n"));
          setEditing({ ...current, model: event.target.value });
        }} /></label>
        <label>Imagem de prévia (URL HTTPS) <input type="url" value={current.preview} onChange={(event) => {
          if (!editing) setLabels(current.labels.join("\n"));
          setEditing({ ...current, preview: event.target.value });
        }} /></label>
        <p>Versão {current.version || "inicial"}</p>
        {menu.canManage && <button className="crm-primary" disabled={busy}>Publicar versão</button>}
      </fieldset>
    </form>
    {message && <p role="status">{message}</p>}
    <details className="p06-disclosure"><summary>Critérios de avanço</summary>
      <dl>{Object.entries(criteria).map(([stage, criterion]) => <div key={stage}><dt>{stage}</dt><dd>{criterion}</dd></div>)}</dl></details>
  </section>;
}

export function CommercialToday({ state, deals, open, settings }: {
  state: State; deals: Deal[]; open: (deal: Deal) => void; settings: (view: "funil" | "jornada") => void;
}) {
  const day = today();
  const appointments = deals.filter((deal) => deal.due === day).sort((a, b) => dealName(state, a).localeCompare(dealName(state, b)));
  const late = deals.filter((deal) => deal.due && deal.due < day).sort((a, b) => a.due.localeCompare(b.due));
  const negotiations = deals.filter((deal) => deal.stage === "Negociação");
  const reactivate = deals.filter((deal) => originGroup(deal.source) === "Reativação" && deal.due >= day).sort((a, b) => a.due.localeCompare(b.due));
  const links = (list: Deal[]) => list.length ? <ul className="p06-evidence">{list.slice(0, 5).map((item) =>
    <li key={item.id}><span><b>{dealName(state, item)}</b><small>{item.next || item.service}</small></span>
      <button type="button" className="operation-action" aria-label={"Abrir " + dealName(state, item)} onClick={() => open(item)}>{dateLabel(item.due)} <ArrowRight size={15} /></button></li>)}</ul> : <p>Nenhum compromisso nesta seleção.</p>;
  return <div className="p06-stack">
    <div className="p06-metrics">
      {[["Oportunidades ativas", deals.length], ["Em negociação", negotiations.length], ["Retornos hoje", appointments.length], ["Retornos vencidos", late.length]].map(([label, value]) =>
        <article className="p06-panel p06-metric" key={label}><Target aria-hidden="true" /><div><span>{label}</span><strong>{value}</strong></div></article>)}
    </div>
    <div className="p06-split"><section className="p06-panel"><h3><CalendarDays /> Agenda comercial de hoje</h3>{links(appointments)}</section>
      <section className="p06-panel"><h3><CircleAlert /> Próximas ações</h3>{links(late.length ? late : negotiations)}</section></div>
    <div className="p06-split"><section className="p06-panel"><h3><Target /> Negociações prioritárias</h3>{links(negotiations)}</section>
      <section className="p06-panel"><h3><CalendarDays /> Reativações programadas</h3>{links(reactivate)}</section></div>
    <div className="p06-inline"><button type="button" className="crm-secondary" onClick={() => settings("jornada")}>Abrir jornada <ArrowRight size={16} /></button>
      <button type="button" className="crm-secondary" onClick={() => settings("funil")}>Ver conversões <ArrowRight size={16} /></button></div>
  </div>;
}
