import { monday } from "../carteira/model";
import { offsetDay, today } from "../crm/model";
import { campaignPageSize, catalog, dayGap, goalMetrics, quarterDates, type CampaignPage, type DailySeries, type Metric, type MetricRow, type Performance, type Review } from "./model";

import { activeClient } from "../lixeira/server";

type DBValue = string | number | null;
export type Scope = { sql: string; args: DBValue[] };
const metrics = Object.keys(catalog).filter((key) => key !== "opportunities") as Exclude<Metric, "opportunities">[];
const values = (column: string) => metrics.map((metric) => `sum(json_extract(${column},'$.${metric}')) ${metric}`).join(",");
const metaJoin = "m.brand='eba' AND m.provider='meta_ads' AND m.id=s.resource";
const sourceColumns = `s.id,s.company,s.provider,s.resource,json_extract(s.config,'$.name') name,json_extract(s.config,'$.currency') currency,
  coalesce(m.syncedAt,s.synced) synced,coalesce(m.fromDay,s.fromDay) fromDay,coalesce(m.throughDay,s.throughDay) throughDay,s.error,s.googleShared,
  (SELECT count(*) FROM performance_imports i WHERE i.source=s.id) pendingWindows,
  CASE WHEN s.provider='meta_ads' THEN EXISTS(SELECT 1 FROM integration_connections c WHERE
    c.brand='eba' AND c.provider='meta_ads' AND c.resource=s.resource AND c.credential IS NOT NULL)
    WHEN s.googleShared=1 THEN EXISTS(SELECT 1 FROM performance_google_authorizations g WHERE g.provider=s.provider AND g.expired=0)
    ELSE s.credential IS NOT NULL END connected`;

function daily(scope: Scope) {
  return `WITH scoped AS (
    SELECT ${sourceColumns} FROM performance_sources s JOIN crm_accounts a ON a.company=s.company
    LEFT JOIN integration_resources m ON ${metaJoin} WHERE ${scope.sql}
  ), rows AS (
    SELECT s.id,s.company,s.provider,s.resource,s.name sourceName,s.currency,g.campaign,g.day,
      json_extract(g.data,'$.name') campaignName,json_extract(g.data,'$.values') data
    FROM scoped s JOIN performance_daily g ON g.source=s.id WHERE g.day BETWEEN ? AND ?
    UNION ALL
    SELECT s.id,s.company,s.provider,s.resource,s.name,s.currency,r.id,r.day,
      json_extract(r.data,'$.name'),
      json_object('spend',json_extract(r.data,'$.spend'),'paidImpressions',json_extract(r.data,'$.impressions'),'paidClicks',json_extract(r.data,'$.clicks'))
    FROM scoped s JOIN integration_readings r ON r.brand='eba' AND r.provider='meta_ads' AND r.resource=s.resource
    WHERE s.provider='meta_ads' AND r.day BETWEEN ? AND ?
  ) `;
}

function accountRows(db: D1Database, scope: Scope) {
  return db.prepare(`SELECT a.company id,c.name FROM crm_accounts a JOIN crm_companies c ON c.id=a.company
    WHERE ${scope.sql} ORDER BY c.name`).bind(...scope.args);
}

function sourceRows(db: D1Database, scope: Scope) {
  return db.prepare(`SELECT ${sourceColumns} FROM performance_sources s JOIN crm_accounts a ON a.company=s.company
    LEFT JOIN integration_resources m ON ${metaJoin} WHERE ${scope.sql} ORDER BY s.company,s.provider,s.resource`).bind(...scope.args);
}

export async function getPerformanceSources(db: D1Database, scope: Scope) {
  const [accounts, sources] = await db.batch<Row>([accountRows(db, scope), sourceRows(db, scope)]);
  return { accounts: accounts.results as Performance["accounts"], sources: sources.results as Performance["sources"] };
}

type Row = Record<string, unknown>;
export function mapMetric(row: Row): MetricRow {
  const report: MetricRow = {
    source: String(row.id), provider: row.provider as MetricRow["provider"], resource: String(row.resource), company: String(row.company),
    campaign: String(row.campaign || ""), currency: String(row.currency || ""), name: String(row.name || "Conta"),
    first: String(row.first), last: String(row.last), days: Number(row.days),
    campaigns: typeof row.campaigns === "number" ? row.campaigns : undefined, values: {},
  };
  for (const key of metrics) if (typeof row[key] === "number") report.values[key] = row[key];
  if (typeof row.coverage === "string") report.coverage = JSON.parse(row.coverage);
  return report;
}

const coverage = "json_object(" + metrics.map(metric =>
  `'${metric}',count(DISTINCT CASE WHEN json_type(data,'$.${metric}') IN ('integer','real') THEN day END)`).join(",") + ")";

export function reportRows(db: D1Database, scope: Scope, from: string, through: string) {
  return db.prepare(daily(scope) + `SELECT id,company,provider,resource,currency,'' campaign,max(sourceName) name,
    min(day) first,max(day) last,count(DISTINCT day) days,count(DISTINCT nullif(campaign,'')) campaigns,${values("data")},${coverage} coverage
    FROM rows GROUP BY id ORDER BY company,provider,id`).bind(...scope.args, from, through, from, through);
}

export async function getCampaignPage(db: D1Database, scope: Scope, from: string, through: string, page: number, source = ""): Promise<CampaignPage> {
  const result = await db.prepare(daily(scope) + `SELECT id,company,provider,resource,currency,campaign,
    coalesce(max(nullif(campaignName,'')),max(sourceName)) name,min(day) first,max(day) last,
    count(DISTINCT day) days,${values("data")} FROM rows WHERE campaign<>'' AND (?='' OR id=?)
    GROUP BY id,campaign ORDER BY company,provider,id,spend DESC,campaign LIMIT ? OFFSET ?`)
    .bind(...scope.args, from, through, from, through, source, source, campaignPageSize + 1, (page - 1) * campaignPageSize).all<Row>();
  return { rows: result.results.slice(0, campaignPageSize).map(mapMetric), next: result.results.length > campaignPageSize };
}

export async function getDailySeries(db: D1Database, scope: Scope, from: string, through: string, source: string, metric: Metric): Promise<DailySeries | null> {
  const [metadata, points] = await db.batch<Row>([
    db.prepare(`SELECT s.id,json_extract(s.config,'$.name') name,json_extract(s.config,'$.currency') currency,s.provider
      FROM performance_sources s JOIN crm_accounts a ON a.company=s.company WHERE (${scope.sql}) AND s.id=?`).bind(...scope.args, source),
    db.prepare(daily(scope) + `SELECT day,sum(json_extract(data,?)) value FROM rows WHERE id=?
      GROUP BY day ORDER BY day`).bind(...scope.args, from, through, from, through, "$." + metric, source),
  ]);
  const info = metadata.results[0];
  if (!info) return null;
  const observed = new Map(points.results.flatMap((row) => typeof row.value === "number" ? [[String(row.day), row.value] as const] : []));
  return {
    name: String(info.name || "Fonte"), currency: String(info.currency || ""), provider: info.provider as MetricRow["provider"],
    points: Array.from({ length: dayGap(through, from) + 1 }, (_, index) => {
      const day = offsetDay(from, index);
      return { day, value: observed.get(day) ?? null };
    }),
  };
}

export function opportunities(db: D1Database, scope: Scope, from: string, through: string) {
  return db.prepare(`SELECT a.company,count(r.id) value FROM crm_accounts a
    LEFT JOIN crm_deals d ON d.company=a.company LEFT JOIN crm_activities r ON r.deal=d.id AND r.revision=1 AND r.at>=? AND r.at<?
    WHERE ${scope.sql} GROUP BY a.company`).bind(from + "T03:00:00", offsetDay(through, 1) + "T03:00:00", ...scope.args);
}

const median = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
export function anomalies(raw: Row[], from: string) {
  const groups = new Map<string, Row[]>();
  for (const row of raw) {
    const key = String(row.id) + ":" + new Date(String(row.day) + "T12:00:00Z").getUTCDay();
    const group = groups.get(key) || [];
    group.push(row); groups.set(key, group);
  }
  const alerts: Performance["anomalies"] = [];
  const compared = new Set<string>();
  for (const rows of groups.values()) {
    for (const [index, row] of rows.entries()) {
      const day = String(row.day);
      if (day < from) break;
      const previous = rows.slice(index + 1).filter(item => dayGap(day, String(item.day)) <= 56);
      for (const metric of metrics) {
        const value = row[metric];
        const samples = previous.flatMap((item) => typeof item[metric] === "number" ? [item[metric]] : []);
        if (typeof value !== "number" || samples.length < 4) continue;
        compared.add(String(row.id));
        const expected = median(samples);
        const mad = median(samples.map(item => Math.abs(item - expected)));
        const floor = metric === "spend" ? 10 : metric === "adConversions" ? 3 : 5;
        const delta = Math.abs(value - expected);
        if (delta >= Math.max(floor, Math.abs(expected) * .25) && (!mad || delta / (1.4826 * mad) >= 3.5)) {
          alerts.push({ source: String(row.id), company: String(row.company), metric, day, value, expected, samples: samples.length });
        }
      }
    }
  }
  return { alerts: alerts.sort((a, b) => b.day.localeCompare(a.day)), compared: [...compared] };
}

function anomalyWindow(from: string, through: string) {
  const recent = offsetDay(through, -13);
  return from > recent ? from : recent;
}

function anomalyRows(db: D1Database, scope: Scope, from: string, through: string) {
  const baseline = offsetDay(anomalyWindow(from, through), -56);
  return db.prepare(daily(scope) + `SELECT r.id,r.company,r.day,${values("r.data")}
    FROM rows r JOIN scoped s ON s.id=r.id WHERE r.day<=s.throughDay
    GROUP BY r.id,r.day ORDER BY r.day DESC`).bind(...scope.args, baseline, through, baseline, through);
}

export async function detectAnomalies(db: D1Database, scope: Scope, from: string, through: string) {
  const rows = await anomalyRows(db, scope, from, through).all<Row>();
  return anomalies(rows.results, anomalyWindow(from, through));
}

export async function getPerformance(db: D1Database, scope: Scope, from: string, through: string, quarter: string, admin: boolean, day = today()): Promise<Performance> {
  const q = quarterDates(quarter);
  const quarterThrough = q.end < day ? q.end : day;
  const reviewWeek = offsetDay(monday(day), -7);
  const [accounts, sources, totals, leads, stats, goals, qLeads, qData, qTrend, qCrmTrend, reviews] = await db.batch<Row>([
    accountRows(db, scope),
    sourceRows(db, scope),
    reportRows(db, scope, from, through),
    opportunities(db, scope, from, through),
    anomalyRows(db, scope, from, through),
    db.prepare(`SELECT t.company,t.metric,t.target FROM performance_targets t JOIN crm_accounts a ON a.company=t.company
      WHERE t.quarter=? AND ${scope.sql}`).bind(quarter, ...scope.args),
    opportunities(db, scope, q.start, quarterThrough),
    reportRows(db, scope, q.start, quarterThrough),
    db.prepare(daily(scope) + `SELECT company,date(day,'weekday 0','-6 days') week,
      sum(json_extract(data,'$.sessions')) sessions,sum(json_extract(data,'$.keyEvents')) keyEvents,
      sum(json_extract(data,'$.organicClicks')) organicClicks FROM rows GROUP BY company,week ORDER BY week`)
      .bind(...scope.args, q.start, quarterThrough, q.start, quarterThrough),
    db.prepare(`SELECT a.company,date(r.at,'-3 hours','weekday 0','-6 days') week,count(*) opportunities
      FROM crm_accounts a JOIN crm_deals d ON d.company=a.company JOIN crm_activities r ON r.deal=d.id AND r.revision=1
      WHERE ${scope.sql} AND r.at>=? AND r.at<? GROUP BY a.company,week ORDER BY week`)
      .bind(...scope.args, q.start + "T03:00:00", offsetDay(quarterThrough, 1) + "T03:00:00"),
    db.prepare(`SELECT r.data FROM performance_reviews r JOIN crm_accounts a ON a.company=r.company
      WHERE r.week=? AND ${scope.sql} ORDER BY r.company`).bind(reviewWeek, ...scope.args),
  ]);
  const quarterRows = qData.results.map(mapMetric);
  const targets: Performance["targets"] = goals.results.flatMap((goal) => {
    const metric = goalMetrics.find((item) => item === goal.metric);
    if (!metric) return [];
    const company = String(goal.company);
    const supporting = quarterRows.filter((row) => row.company === company && row.values[metric] !== undefined);
    const isCrm = metric === "opportunities";
    const actual = isCrm ? (quarterThrough >= q.start ? Number(qLeads.results.find((row) => row.company === company)?.value || 0) : null) :
      supporting.length ? supporting.reduce((sum, row) => sum + (row.values[metric] || 0), 0) : null;
    const observedThrough = isCrm ? (actual === null ? "" : quarterThrough) : supporting.map((row) => row.last).sort().at(-1) || "";
    const elapsed = observedThrough ? dayGap(observedThrough, q.start) + 1 : 0;
    const complete = isCrm || supporting.every((row) => row.first === q.start && row.last === observedThrough && row.days === elapsed);
    const projection = actual !== null && elapsed > 0 && complete
      ? Math.round(actual * (dayGap(q.end, q.start) + 1) / elapsed) : null;
    let cumulative = 0;
    const trend = (isCrm ? qCrmTrend : qTrend).results.flatMap((row) => {
      if (row.company !== company || typeof row[metric] !== "number") return [];
      cumulative += row[metric];
      return [{ week: String(row.week), value: cumulative }];
    });
    return [{ company, metric, target: Number(goal.target), actual, projection, observedThrough, trend }];
  });
  const detection = anomalies(stats.results, anomalyWindow(from, through));
  return {
    accounts: accounts.results as Performance["accounts"], admin, from, through, quarter,
    sources: sources.results as Performance["sources"], rows: totals.results.map(mapMetric),
    opportunities: leads.results as Performance["opportunities"], targets, anomalies: detection.alerts, anomalySources: detection.compared,
    reviews: reviews.results.map((row) => JSON.parse(String(row.data)) as Review),
  };
}

export async function prepareReviews(db: D1Database, day = today()) {
  const week = offsetDay(monday(day), -7), end = offsetDay(week, 6);
  const cutoff = offsetDay(end, 1) + "T03:00:00";
  // Use the start of this attempt to keep an older concurrent snapshot from overwriting a newer one.
  const generated = new Date().toISOString();
  const retryBefore = new Date(Date.parse(generated) - 60 * 60_000).toISOString();
  const accounts = await db.prepare(`SELECT a.company FROM crm_accounts a
    LEFT JOIN performance_reviews r ON r.company=a.company AND r.week=? WHERE a.since<? AND ${activeClient("a.company")}
    AND (r.company IS NULL OR (coalesce(json_array_length(r.data,'$.pending'),-1)<>0 AND r.generated<?))
    ORDER BY r.generated,a.company LIMIT 20`).bind(week, cutoff, retryBefore).all<{ company: string }>();
  if (!accounts.results.length) return;
  const companies = JSON.stringify(accounts.results.map(({ company }) => company));
  const scope = { sql: "a.company IN (SELECT value FROM json_each(?))", args: [companies] };
  const [rows, leads, decisions, lagging] = await db.batch<Row>([
    reportRows(db, scope, week, end),
    opportunities(db, scope, week, end),
    db.prepare(`WITH latest AS (
        SELECT p.id,p.company,json_extract(p.data,'$.step') step,json_extract(p.data,'$.status') status,
          json_extract(p.data,'$.at') at,p.version
        FROM carteira_decisions p JOIN crm_accounts a ON a.company=p.company WHERE ${scope.sql}
        AND json_extract(p.data,'$.at')<?
        AND NOT EXISTS(SELECT 1 FROM carteira_decisions n WHERE n.id=p.id AND n.version>p.version AND json_extract(n.data,'$.at')<?)
      ), ranked AS (
        SELECT *,row_number() OVER(PARTITION BY company ORDER BY version DESC,id) position
        FROM latest WHERE status='Aberta' OR at>=?
      ) SELECT company,id,step,status FROM ranked WHERE position<=12 ORDER BY company,position`)
      .bind(companies, cutoff, cutoff, week + "T03:00:00"),
    db.prepare(`SELECT s.company,s.provider,s.resource FROM performance_sources s
      JOIN crm_accounts a ON a.company=s.company LEFT JOIN integration_resources m ON ${metaJoin}
      WHERE ${scope.sql} AND coalesce(m.throughDay,s.throughDay)<? AND (s.credential IS NOT NULL OR s.googleShared=1 OR
        EXISTS(SELECT 1 FROM integration_connections c WHERE c.brand='eba' AND c.provider='meta_ads'
          AND s.provider='meta_ads' AND c.resource=s.resource AND c.credential IS NOT NULL))
      ORDER BY s.company,s.provider,s.resource`).bind(companies, end),
  ]);
  const snapshots = accounts.results.map(({ company }) => {
    const review: Review = {
      company, week, generated,
      opportunities: Number(leads.results.find((row) => row.company === company)?.value || 0),
      rows: rows.results.filter((row) => row.company === company).map(mapMetric),
      pending: lagging.results.filter((row) => row.company === company)
        .map((row) => ({ provider: row.provider as NonNullable<Review["pending"]>[number]["provider"], resource: String(row.resource) })),
      decisions: decisions.results.filter((row) => row.company === company)
        .map((row) => ({ id: String(row.id), step: String(row.step || "Abrir decisão"), status: String(row.status) })),
    };
    return db.prepare(`INSERT INTO performance_reviews(company,week,generated,data) SELECT ?1,?2,?3,?4 WHERE ${activeClient("?1")}
        AND NOT EXISTS(SELECT 1 FROM workspace_item_state lifecycle WHERE lifecycle.kind='client'
          AND lifecycle.scope='' AND lifecycle.target=?1 AND lifecycle.at>=?3)
      ON CONFLICT(company,week) DO UPDATE SET generated=excluded.generated,data=excluded.data
      WHERE excluded.generated>performance_reviews.generated AND coalesce(json_array_length(performance_reviews.data,'$.pending'),-1)<>0`)
      .bind(company, week, generated, JSON.stringify(review));
  });
  await db.batch(snapshots);
}
