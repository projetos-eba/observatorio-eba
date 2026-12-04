import { normalize, offsetDay } from "../crm/model";
import { catalog, dayGap, type Metric } from "./model";
import { detectAnomalies, mapMetric, opportunities, reportRows, type Scope } from "./report";

const keywords: [RegExp, Metric][] = [
  [/invest|gasto|verba/, "spend"], [/oportunidade|crm/, "opportunities"], [/sess/, "sessions"],
  [/evento/, "keyEvents"], [/convers/, "adConversions"], [/clique.*organi/, "organicClicks"],
  [/impress.*organi/, "organicImpressions"], [/impress/, "paidImpressions"], [/clique/, "paidClicks"],
];
export function preferredPeriod(from: string, through: string) {
  return { from: offsetDay(from, -dayGap(through, from) - 1), through: offsetDay(from, -1) };
}
export async function observations(db: D1Database, scope: Scope, from: string, through: string) {
  const [media, crm] = await db.batch<Record<string, unknown>>([reportRows(db, scope, from, through), opportunities(db, scope, from, through)]);
  return { rows: media.results.map(mapMetric), opportunities: crm.results.map(r => ({ company: String(r.company), value: Number(r.value) })) };
}

export async function consult(db: D1Database, scope: Scope, input: { from: string; through: string; question: string; metric?: Metric; source?: string }) {
  const { from, through, source } = input;
  const question = normalize(input.question);
  const metric = input.metric || keywords.find(([test]) => test.test(question))?.[1];
  const explain = /por que|motivo|causa|anomali|desvio/.test(question);
  if (explain) {
    const report = await detectAnomalies(db, scope, from, through);
    return { kind: "checks" as const, from, through, metric, rows: report.alerts.filter(a => (!source || a.source === source) && (!metric || a.metric === metric)),
      compared: report.compared.filter(id => !source || id === source) };
  }
  if (!metric || /previ|percentual|taxa/.test(question)) return { kind: "unsupported" as const };
  const chosen: Metric = metric;
  const comparison = /compara|anterior|cresceu|caiu|aumentou|diminuiu|queda/.test(question);
  const rank = /ranking|quais.*mais|qual.*mais|maior|menor/.test(question);
  const previous = preferredPeriod(from, through);
  async function read(start: string, end: string) {
    const data = await observations(db, scope, start, end);
    return metric === "opportunities" ? (source ? [] : data.opportunities.map(r => ({
      ...r, source: "", name: "CRM", currency: "", first: start, last: end, days: dayGap(end, start) + 1,
    }))) : data.rows.flatMap(r => (!source || r.source === source) && r.values[chosen] !== undefined ? [{
      company: r.company, source: r.source, name: r.name, currency: metric === "spend" ? r.currency : "",
      first: r.first, last: r.last, days: r.days, value: r.values[chosen]!,
    }] : []);
  }
  const [current, prior] = await Promise.all([read(from, through), comparison ? read(previous.from, previous.through) : Promise.resolve([])]);
  if (rank) {
    const grouped = new Map<string, { company: string; currency: string; value: number; evidence: typeof current; id: string }>();
    for (const entry of current) {
      const key = JSON.stringify([entry.company, entry.currency, !entry.currency && metric === "spend" ? entry.source : ""]);
      const row = grouped.get(key) || { company: entry.company, currency: entry.currency, value: 0, evidence: [], id: key };
      row.value += entry.value; row.evidence.push(entry); grouped.set(key, row);
    }
    return { kind: "rank" as const, label: catalog[metric].name, from, through, rows: [...grouped.values()].sort((a, b) =>
      a.currency.localeCompare(b.currency) || (/menor/.test(question) ? a.value - b.value : b.value - a.value)) };
  }
  const index = (r: (typeof current)[number]) => JSON.stringify([r.company, r.source, r.currency]);
  const previousRows = new Map(prior.map(r => [index(r), r]));
  const currentRows = new Set(current.map(index));
  const rows = current.map(r => {
    const other = previousRows.get(index(r));
    const comparable = other && other.days === dayGap(previous.through, previous.from) + 1 && r.days === dayGap(through, from) + 1;
    return { ...r, previous: other?.value, delta: comparable ? r.value - other.value : null };
  });
  const previousOnly = prior.filter(row => !currentRows.has(index(row)));
  return { kind: comparison ? "comparison" as const : "total" as const, label: catalog[metric].name, from, through, previous, previousOnly, rows };
}
