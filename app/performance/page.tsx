"use client";

import { AccentSurface } from "../workspace/accent-surface";

import { Activity, SlidersHorizontal } from "lucide-react";
import { PerformanceWorkspace, usePerformanceDashboard } from "./p12-workspace";
import { useEffect, useState, type FormEvent } from "react";
import { dateLabel, offsetDay, today } from "../crm/model";
import { accessDenied, workspaceError, writeWorkspace, type WorkspaceRequestError } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import { Copilot } from "./copilot";
import { WorkspaceShell } from "../workspace/shell";
import { anomalyChecks, catalog, dayGap, goalMetrics, googleConnectionsHref, providerNames, quarterOf, type CampaignPage, type DailySeries, type Metric, type MetricRow, type Performance } from "./model";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "../execucao/workspace.css";
import "./workspace.css";
import "./p12.css";

const format = (number: number) => number.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
function measure(metric: Metric, value: number, currency = "") {
  return metric === "spend" && currency ? currency + " " + format(value) : format(value);
}
const fields = Object.keys(catalog) as Metric[];
const supportedMetrics: Partial<Record<MetricRow["provider"], Metric[]>> = {
  meta_ads: ["spend", "paidImpressions", "paidClicks"],
  google_ads: ["spend", "paidImpressions", "paidClicks", "adConversions"],
  ga4: ["sessions", "keyEvents"],
  search_console: ["organicClicks", "organicImpressions"],
};
const urlAccount = (company: string) => "/carteira?" + new URLSearchParams({ vista: "contas", conta: company });
function sourceLink(row: Pick<MetricRow, "provider" | "resource" | "source">) {
  return row.provider === "meta_ads" ? "/integracoes?" + new URLSearchParams({ app: "meta_ads", recurso: row.resource }) : "#fonte-" + row.source;
}
const sourceLabel = (row: MetricRow) => providerNames[row.provider] + " · " + row.resource;

type Spend = { total: number; complete: boolean; sources: Set<string> };
function summarize(rows: MetricRow[], expectedDays: number) {
  const summaries = new Map<string, { spend: Map<string, Spend>; campaigns: number }>();
  for (const row of rows) {
    const summary = summaries.get(row.company) || { spend: new Map<string, Spend>(), campaigns: 0 };
    summary.campaigns += row.campaigns || 0;
    if (row.values.spend !== undefined) {
      const currency = row.currency || "Moeda desconhecida · " + row.resource;
      const entry = summary.spend.get(currency) || { total: 0, complete: true, sources: new Set<string>() };
      entry.total += row.values.spend;
      entry.complete &&= row.days === expectedDays;
      entry.sources.add(row.source);
      summary.spend.set(currency, entry);
    }
    summaries.set(row.company, summary);
  }
  return summaries;
}

function spendLabel(spend?: Map<string, Spend>) {
  return spend?.size ? [...spend].map(([currency, entry]) =>
    measure("spend", entry.total, currency) + (entry.complete ? "" : " (parcial)")).join(" · ") : "Sem leitura";
}

export default function PerformancePage() {
  const day = today();
  const [period, setPeriod] = useState(() => {
    const end = offsetDay(day, -4);
    return { de: offsetDay(end, -29), ate: end, trimestre: quarterOf(day) };
  });
  const [company, setCompany] = useState("");
  const [source, setSource] = useState("");
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      setCompany(params.get("cliente") || "");
      setSource(params.get("fonte") || "");
      // Keep bookmarks from the first Google authorization rollout working.
      if (params.has("google")) {
        const target = new URL(googleConnectionsHref(), window.location.origin);
        target.searchParams.set("google", params.get("google") || "");
        window.location.replace(target);
        return;
      }
      setPeriod(prior => ({ de: params.get("de") || prior.de, ate: params.get("ate") || prior.ate, trimestre: params.get("trimestre") || prior.trimestre }));
      setRequested(true);
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!requested) return;
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries({ ...period, cliente: company, fonte: source })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url);
  }, [requested, period, company, source]);
  const [busy, setBusy] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [writeError, setWriteError] = useState<WorkspaceRequestError>();
  const query = useWorkspaceQuery<Performance>(requested ? "/api/performance?" + new URLSearchParams({ ...period, ...(company ? { cliente: company } : {}) }) : "", "Performance indisponível.");
  const error = writeError || query.error;
  const data = accessDenied(writeError) ? undefined : query.data;
  const { loading, refresh } = query;

  async function save(action: Record<string, unknown>) {
    if (busy || loading) return false;
    setBusy(true); setNotice(""); setWriteError(undefined);
    try {
      const response = await writeWorkspace<{ message?: string }>("/api/performance", action, "Não foi possível concluir a alteração.");
      setNotice(response.message || "Alteração salva.");
      refresh();
      return true;
    } catch (problem) {
      setWriteError(workspaceError(problem, "Não foi possível concluir a alteração."));
      return false;
    } finally { setBusy(false); }
  }
  async function saveSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    const get = (name: string) => String(input.get(name) || "").trim();
    if (await save({
      action: "source", company: get("company"), provider: "meta_ads", resource: get("resource"), name: get("name"),
    })) form.reset();
  }
  const names = new Map(data?.accounts.map(({ id, name }) => [id, name]));
  const visible = data?.rows.filter((row) => (!company || company === row.company) && (!source || row.source === source)) || [];
  const scoped = <T extends { company: string }>(rows: T[]) => rows.filter((row) => !company || company === row.company);
  const accounts = accessDenied(error) ? [] : query.previous?.accounts || [];
  const options = accounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>);
  const visibleAccounts = data?.accounts.filter(account => !company || account.id === company) || [];
  const opportunities = new Map(data?.opportunities.map(({ company, value }) => [company, value]));
  const dashboard = usePerformanceDashboard(data, company, source);
  const initialRange = period.ate === offsetDay(day, -4) && dayGap(period.ate, period.de) === 29;
  const dashboardData = dashboard.data;
  const initialView = !company && !source && initialRange;
  const setup = !!data && !!dashboardData && initialView &&
    !data.sources.length && !data.reviews.length && !dashboardData.indicators.length && !dashboardData.signals.length &&
    !dashboardData.reports.length && !dashboardData.investigations.length && !dashboardData.current.media.length &&
    !dashboardData.hasCommercialHistory;
  const showResults = !!data && !setup && (!!dashboardData || !!dashboard.error || !!data.readOnly);
  const showControls = !setup && (showResults || (requested && (!initialView || (!!dashboard.previous && dashboard.loading))));
  const prior = useWorkspaceQuery<{ from: string; through: string; rows: MetricRow[]; opportunities: Performance["opportunities"] }>(
    showResults && data ? "/api/performance?" + new URLSearchParams({ ...period, vista: "comparacao", ...(data.readOnly ? { cliente: company } : {}) }) : "", "Não foi possível carregar o período anterior.");
  const summaries = summarize(visible, data ? dayGap(data.through, data.from) + 1 : 0);
  const priorSummaries = summarize(prior.data?.rows.filter(row => !source || row.source === source) || [],
    prior.data ? dayGap(prior.data.through, prior.data.from) + 1 : 0);
  const priorCrm = new Map(prior.data?.opportunities.map(r => [r.company, r.value]));
  const visibleAnomalies = scoped(data?.anomalies || []).filter(item => !source || item.source === source);
  const selectedSource = data?.sources.find(row => row.id === source && (!company || row.company === company));
  const dailyMetrics = selectedSource ? supportedMetrics[selectedSource.provider] || [] : [];
  const [requestedMetric, setRequestedMetric] = useState<Metric>("spend");
  const dailyMetric = dailyMetrics.includes(requestedMetric) ? requestedMetric : dailyMetrics[0];
  const series = useWorkspaceQuery<DailySeries>(selectedSource && dailyMetric
    ? "/api/performance?" + new URLSearchParams({ ...period, vista: "serie", fonte: selectedSource.id, indicador: dailyMetric, ...(data?.readOnly ? { cliente: company } : {}) }) : "", "Série diária indisponível.");
  const largestReading = Math.max(1, ...(series.data?.points.map(point => point.value ?? 0) || []));
  const count = [...summaries.values()].reduce((sum, item) => sum + item.campaigns, 0);
  const [showCampaigns, setShowCampaigns] = useState(false);
  const [campaignPage, setCampaignPage] = useState(1);
  const campaignUrl = data && count && showCampaigns
    ? "/api/performance?" + new URLSearchParams({ ...period, vista: "campanhas", cliente: company, fonte: source, pagina: String(campaignPage) }) : "";
  const campaigns = useWorkspaceQuery<CampaignPage>(campaignUrl, "Não foi possível carregar as campanhas.");
  return <WorkspaceShell current="/performance" title="Performance">
    {data?.readOnly && <p role="status">Cliente na Lixeira · performance histórica.</p>}
    {setup ? <header className="p12-setup-heading">
      <h1>Performance</h1><p>Indicadores, metas e resultados dos seus clientes.</p>
    </header> : <AccentSurface className="p12-heading" variant="wave">
      <div className="p12-heading-icon"><Activity size={29}/></div>
      <div><span className="p12-context">Performance</span><h1>Visão geral</h1><p>Acompanhe resultados, investigue desvios e prepare relatórios por cliente.</p></div>
      {data?.admin && <a className="crm-secondary" href={googleConnectionsHref(company)}>Gerenciar conexões</a>}
    </AccentSurface>}
    {showResults && <nav className="performance-nav p12-nav" aria-label="Seções de Performance">
      <a href="#visao-performance">Visão geral</a><a href="#indicadores-performance">Indicadores e metas</a>
      <a href="#investigacoes">Investigações</a><a href="#relatorios-performance">Relatórios</a><a href="#resumo-performance">Comparativo e fontes</a>
    </nav>}
    {showControls && <>
    <button className="p12-filters-toggle crm-secondary" type="button" aria-expanded={filtersOpen} aria-controls="filtros-performance"
      onClick={()=>setFiltersOpen(value=>!value)}><SlidersHorizontal size={17}/>Filtros<span>{names.get(company) || "Todos os clientes"}</span></button>
    <form className="delivery-form performance-filters" id="filtros-performance" data-expanded={filtersOpen} aria-label="Filtrar resultados" key={JSON.stringify(period)} onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      setWriteError(undefined);
      setPeriod({ de: String(values.get("de")), ate: String(values.get("ate")), trimestre: period.trimestre });
      setCampaignPage(1);
      setFiltersOpen(false);
    }}>
      <label>Período<select aria-label="Período rápido" value={[7,30,90].find(days=>dayGap(period.ate,period.de)===days-1 && period.ate===offsetDay(day,-4)) || ""}
        onChange={event=>{
          const duration=Number(event.target.value);
          if(!duration)return;
          const ate=offsetDay(day,-4);
          setWriteError(undefined);setCampaignPage(1);
          setPeriod(current=>({...current,de:offsetDay(ate,1-duration),ate}));
        }}>
        <option value="">Personalizado</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option>
      </select></label>
      <label>De<input type="date" name="de" defaultValue={period.de} max={day} required /></label>
      <label>Até<input type="date" name="ate" defaultValue={period.ate} max={day} required /></label>
      <label>Cliente<select value={company} onChange={(event) => { setCompany(event.target.value); setSource(""); setCampaignPage(1); }}><option value="">Todos os clientes</option>{options}</select></label>
      <label>Fonte<select value={source} onChange={event => {setSource(event.target.value); setCampaignPage(1);}}>
        <option value="">Todas as fontes</option>{scoped(query.previous?.sources || []).map(row => <option key={row.id} value={row.id}>{providerNames[row.provider]} · {row.name}</option>)}
      </select></label>
      <button className="crm-secondary">Aplicar período</button>
    </form>
    </>}

    {error && <p className="crm-error" role="alert">{error.message} {error.status === 401 ? <a href="/signin-with-chatgpt?return_to=%2Fperformance">Entrar</a> :
      <button type="button" onClick={() => { setWriteError(undefined); if (accessDenied(writeError)) query.reset(); else refresh(); }}>Recarregar</button>}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">Carregando indicadores…</p>}
    {data && !data.readOnly && <PerformanceWorkspace key={[company,source,data.from,data.through].join("|")} performance={data} company={company}
      dashboard={dashboard} setup={setup} selectCompany={account=>{setCompany(account);setSource("");setCampaignPage(1);}}/>}
    {data && showResults && <>
      <AccentSurface tone="quiet" className="delivery-panel performance-results" id="resumo-performance"><h2>Comparativo por cliente</h2><p>{dateLabel(data.from)} a {dateLabel(data.through)}</p>
        {prior.data && <p>Período anterior · {dateLabel(prior.data.from)} a {dateLabel(prior.data.through)}</p>}
        {prior.error && <p role="alert">{prior.error.message} <button onClick={prior.refresh}>Tentar novamente</button></p>}
        {!data.accounts.length && <p>Nenhuma conta disponível. <a href="/crm?vista=funil">Abrir funil</a></p>}
        <div className="delivery-table performance-table" role="region" aria-label="Comparativo por cliente" tabIndex={0}><table className="operation-queue"><thead><tr>
          {["Cliente", "Investimento", "Investimento anterior", "Variação do investimento", "Campanhas", "Oportunidades no CRM"].map((label) => <th key={label} scope="col">{label}</th>)}
        </tr></thead><tbody>{visibleAccounts.map((item) => {
          const summary = summaries.get(item.id);
          const totals = summary?.spend;
          const previous = priorSummaries.get(item.id)?.spend;
          const change = [...(totals || [])].flatMap(([currency, entry]) => {
            const other = previous?.get(currency);
            if (!/^[A-Z]{3}$/.test(currency) || !entry.complete || !other?.complete ||
              entry.sources.size !== other.sources.size || ![...entry.sources].every(id => other.sources.has(id))) return [];
            const amount = entry.total - other.total;
            return [(amount > 0 ? "+" : "") + measure("spend", amount, currency)];
          });
          return <tr key={item.id}><th scope="row"><a href={urlAccount(item.id)}>{item.name}</a></th>
            <td>{spendLabel(totals)}</td><td>{prior.loading ? "Carregando…" : spendLabel(previous)}</td>
            <td>{change.join(" · ") || (totals?.size && previous?.size ? "Cobertura insuficiente" : "—")}</td>
            <td>{summary?.campaigns || (totals?.size ? 0 : "Sem leitura")}</td>
            <td>{format(opportunities.get(item.id) || 0)}{priorCrm.has(item.id) && " · anterior " + format(priorCrm.get(item.id)!)}</td></tr>;
        })}</tbody></table></div>
        {count > 0 && <details open={showCampaigns} onToggle={(event) => setShowCampaigns(event.currentTarget.open)}><summary>Comparar campanhas · {count}</summary>
          {campaigns.loading && <p role="status">Carregando campanhas…</p>}
          {campaigns.error && <p className="crm-error" role="alert">{campaigns.error.message} <button type="button" onClick={campaigns.refresh}>Tentar novamente</button></p>}
          {campaigns.data && <>
          <div className="delivery-table performance-table" role="region" aria-label="Resultados por campanha" tabIndex={0}><table className="operation-queue"><thead><tr>
            {["Campanha", "Cliente", "Fonte", "Investimento", "Cliques", "Dias com leitura"].map((label) => <th key={label} scope="col">{label}</th>)}
          </tr></thead><tbody>{campaigns.data.rows.map((row) => <tr key={row.source + ":" + row.campaign}>
            <th scope="row">{row.name}</th><td>{names.get(row.company)}</td><td><a href={sourceLink(row)}>{providerNames[row.provider]}</a></td>
            <td>{row.values.spend === undefined ? "—" : measure("spend", row.values.spend, row.currency)}</td><td>{row.values.paidClicks ?? "—"}</td><td>{row.days}</td>
          </tr>)}</tbody></table></div>
          <div className="delivery-form">
            <button type="button" className="crm-secondary" disabled={campaignPage === 1} onClick={() => setCampaignPage((page) => page - 1)}>Anterior</button>
            <span>Página {campaignPage}</span>
            <button type="button" className="crm-secondary" disabled={!campaigns.data.next} onClick={() => setCampaignPage((page) => page + 1)}>Próxima</button>
          </div>
          </>}
        </details>}
      </AccentSurface>
      {selectedSource && dailyMetric && <section className="delivery-panel"><h2>Evolução diária</h2>
        <label>Indicador <select value={dailyMetric} onChange={event => setRequestedMetric(event.target.value as Metric)}>
          {dailyMetrics.map(metric => <option key={metric} value={metric}>{catalog[metric].name}</option>)}
        </select></label>
        {series.loading && <p role="status">Carregando série diária…</p>}
        {series.error && <p role="alert">{series.error.message} <button onClick={series.refresh}>Tentar novamente</button></p>}
        {series.data && series.data.points.some(point => point.value !== null) && <div className="performance-series" aria-hidden="true">
          {series.data.points.map(point => {
            return <span key={point.day} title={dateLabel(point.day) + " · " + (point.value === null ? "Sem leitura" : measure(dailyMetric, point.value, series.data?.currency))}
              data-empty={point.value === null} style={{ height: point.value === null ? undefined : Math.max(4, Math.min(100, 100 * point.value / largestReading)) + "%" }} />;
          })}
        </div>}
        {series.data && <details><summary>{series.data.points.filter(point => point.value !== null).length} de {series.data.points.length} dias com leitura · Ver valores</summary>
          <div className="delivery-table" role="region" aria-label="Valores diários do indicador" tabIndex={0}><table className="operation-queue"><thead><tr><th scope="col">Data</th><th scope="col">{catalog[dailyMetric].name}</th></tr></thead>
            <tbody>{series.data.points.map(point => <tr key={point.day}><th scope="row">{dateLabel(point.day)}</th>
              <td>{point.value === null ? "Sem leitura" : measure(dailyMetric, point.value, series.data?.currency)}</td></tr>)}</tbody>
          </table></div>
        </details>}
      </section>}
      <section className="delivery-panel" id="anomalias-performance"><h2>Anomalias</h2>
        {visibleAnomalies.length ? <ul>{visibleAnomalies.map((item) => {
          const source = data.sources.find((row) => row.id === item.source);
          return <li key={item.source + item.metric + item.day}>{names.get(item.company)} · {catalog[item.metric].name} · {dateLabel(item.day)} · {measure(item.metric, item.value, source?.currency)}
            {" "}vs. mediana de {measure(item.metric, item.expected, source?.currency)} em {item.samples} dias equivalentes.
            {" "}{anomalyChecks[item.metric]} <a href={"#fonte-" + item.source}>Ver fonte</a></li>;
        })}</ul> : <p>{scoped(data.sources).some(row => (!source || row.id === source) && data.anomalySources?.includes(row.id))
          ? "Nenhum desvio sinalizado nas fontes com histórico suficiente."
          : "Histórico insuficiente. Aguarde quatro leituras completas do mesmo dia da semana."}</p>}
      </section>
      {!data.readOnly && <Copilot key={[company, source, data.from, data.through].join("|")} data={data} names={names} company={company} source={source} />}
      <section className="delivery-panel" id="metas-performance"><h2>Metas e realizado</h2>
        <form className="delivery-form" key={data.quarter} onSubmit={event => {
          event.preventDefault();
          const quarter = String(new FormData(event.currentTarget).get("quarter"));
          setPeriod(current => ({ ...current, trimestre: quarter }));
        }}><label>Trimestre<input name="quarter" defaultValue={data.quarter} pattern="20[0-9]{2}-Q[1-4]" title="Exemplo 2026-Q4" required /></label>
          <button className="crm-secondary">Ver metas</button></form>
        {scoped(data.targets).length ? <ul>{scoped(data.targets).map((goal) => <li key={goal.company + goal.metric}>
          <b>{names.get(goal.company)} · {catalog[goal.metric].name}</b> · {goal.actual === null ? "Sem leitura" : format(goal.actual)} de {format(goal.target)}
          {" "}<progress aria-label={"Progresso de " + catalog[goal.metric].name} max={goal.target} value={goal.actual === null ? undefined : Math.min(goal.target, goal.actual)} />
          {goal.observedThrough && " · até " + dateLabel(goal.observedThrough)}
          {goal.projection !== null ? " · projeção de " + format(goal.projection) + (goal.projection < goal.target ? " · risco de ficar abaixo da meta" : "") : " · cobertura insuficiente para projeção"}
          {goal.trend.length > 0 && <details><summary>Evolução acumulada</summary><ol>
            {goal.trend.map((point) => <li key={point.week}>Semana de {dateLabel(point.week)} · {format(point.value)}</li>)}
          </ol></details>}
        </li>)}</ul> : <p>Nenhuma meta registrada neste trimestre.</p>}
        {data.admin && data.accounts.length > 0 && <form className="delivery-form" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void save({ action: "target", company: form.get("company"), quarter: data.quarter, metric: form.get("metric"), target: Number(form.get("target")) });
        }}>
          <label>Cliente<select name="company" defaultValue={company} key={company} required><option value="">Selecione</option>{options}</select></label>
          <label>Indicador<select name="metric">{goalMetrics.map((metric) => <option key={metric} value={metric}>{catalog[metric].name}</option>)}</select></label>
          <label>Meta trimestral<input name="target" type="number" required min={1} max={1e10} /></label>
          <button className="crm-primary" disabled={busy || loading}>Salvar meta</button>
        </form>}
      </section>
      <section className="delivery-panel"><h2>Revisão semanal</h2>
        {scoped(data.reviews).length ? scoped(data.reviews).map((review) => <details key={review.company}>
          <summary>{names.get(review.company)} · semana de {dateLabel(review.week)}</summary>
          {review.pending && review.pending.length > 0 && <p>Revisão parcial. Dados restantes de {review.pending.map((source) =>
            providerNames[source.provider] + " · " + source.resource).join(", ")}.</p>}
          <p>{review.opportunities} oportunidades no CRM.</p>
          {review.rows.length ? <ul>{review.rows.map((row) => <li key={row.source}><a href={sourceLink(row)}>{sourceLabel(row)}</a> · {dateLabel(row.first)} a {dateLabel(row.last)} ·
            {" "}{fields.flatMap((metric) => row.values[metric] === undefined ? [] : [catalog[metric].name + " " + measure(metric, row.values[metric], row.currency)]).join(" · ")}</li>)}</ul> : <p>Sem métricas importadas na semana.</p>}
          {review.decisions.length ? <ul>{review.decisions.map((decision) => <li key={decision.id}>
            <a href={urlAccount(review.company) + "#decisao-" + decision.id}>{decision.step}</a> · {decision.status}</li>)}</ul> : <p>Sem decisões abertas ou registradas na semana.</p>}
        </details>) : <p>A síntese da última semana fica disponível depois da rotina agendada.</p>}
      </section>
      <details className="delivery-panel"><summary>Catálogo de indicadores</summary>
        <dl>{fields.map((metric) => <div key={metric}><dt><b>{catalog[metric].name}</b></dt><dd>{catalog[metric].unit} · {catalog[metric].attribution}</dd></div>)}</dl>
      </details>
      <section className="delivery-panel" id="fontes-performance"><h2>Fontes por cliente</h2>
        {scoped(data.sources).length ? <ul>{scoped(data.sources).map((source) => <li key={source.id} id={"fonte-" + source.id}>
          <b>{names.get(source.company)} · {providerNames[source.provider]} · {source.name}</b> · {source.resource}
          {" "}<button className="crm-secondary" type="button" onClick={() => { setSource(source.id); setCampaignPage(1); window.scrollTo({ top: 0 }); }}>Filtrar por fonte</button>
          <p>{source.synced ? "Última coleta " + dateLabel(source.synced) + " · " + dateLabel(source.fromDay) + " a " + dateLabel(source.throughDay) : "Aguardando coleta."} {source.error && " · " + source.error}</p>
          <p>{source.googleShared && !source.connected ? "Aguardando autorização do Google" : !source.connected ? "Desconectada" : source.error ? "Coleta com falha" :
            source.pendingWindows ? "Importação em andamento · " + source.pendingWindows + " períodos na fila" :
            source.synced ? (source.synced.slice(0, 10) < offsetDay(day, -2) ? "Coleta atrasada" : "Coleta em dia") : "Aguardando primeira coleta"}</p>
        </li>)}</ul> : <p>O status das fontes vai aparecer aqui quando houver uma conta vinculada.</p>}
        {data.admin && <a className="crm-secondary" href={googleConnectionsHref(company)}>Gerenciar contas Google</a>}
        {data.admin && data.accounts.length > 0 && <details><summary>Vincular Meta Ads</summary>
          <form className="delivery-form" onSubmit={saveSource}>
            <label>Cliente<select name="company" defaultValue={company} key={company} required><option value="">Selecione</option>{options}</select></label>
            <label>ID da conta Meta Ads<input name="resource" required /></label>
            <label>Nome para exibição<input name="name" required maxLength={240} /></label>
            <a href="/integracoes?app=meta_ads">Ver contas Meta Ads já coletadas</a>
            <button className="crm-primary" disabled={busy || loading}>Validar e conectar</button>
          </form>
        </details>}
      </section>
    </>}
  </WorkspaceShell>;
}
