import { readJsonRequest, RequestBodyError } from "../../../lib/http-body";
import { monday } from "../../carteira/model";
import { offsetDay, today } from "../../crm/model";
import { accountScope, dealScope, getCrmMember } from "../../crm/session";
import { visibleTasks } from "../../execucao/p13-tasks";
import { hasPendingSeries,scopedSeries } from "../../execucao/p13-series";
import { brandsFor, fail, reply, sameOrigin } from "../../conteudo/server";
import { validDate } from "../../carteira/csv";
import { defaultReturnGoal, type Commitment, type Overview } from "../../workspace/overview-model";
import { z } from "zod";

import { activeClient, activeItem, trashEnabled } from "../../lixeira/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre com sua conta para abrir o workspace.", 401);
    const day = today();
    const currentWeek = monday(day);
    const week = new URL(request.url).searchParams.get("semana") || currentWeek;
    if (!validDate(week) || monday(week) !== week) return fail("Semana inválida.");
    const end = offsetDay(week, 6);
    const soon = offsetDay(day, 1);
    const until = end > soon ? end : soon;
    const { db } = session;
    const deals = dealScope(session, "d");
    // Retornos usam a meia-noite UTC−03, tanto nos limites quanto nos grupos diários.
    const returnWindows = [week, offsetDay(week, 7), currentWeek, offsetDay(currentWeek, 7)].map((date) => date + "T03:00:00");
    const accounts = accountScope(session, "a.company");
    const decisions = accountScope(session, "p.company");
    const brands = (await brandsFor(session)).filter((brand) => brand.active && !brand.archivedAt);
    const visibleBrands = JSON.stringify(brands.map((brand) => brand.id));
    const tasks = visibleTasks(session);
    const [member, goal, book, returns, crm, handoffs, pico, pieces, work, editorial, study, activeClients] = await db.batch<Record<string, unknown>>([
      db.prepare("SELECT name FROM crm_members WHERE id=?").bind(session.id),
      db.prepare("SELECT week,target FROM workspace_return_goals WHERE member=? AND week IN (?,?)").bind(session.id, week, currentWeek),
      db.prepare(`SELECT COUNT(DISTINCT a.company) clients, SUM(d.monthly) monthly
        FROM crm_accounts a LEFT JOIN crm_deals d ON d.company=a.company AND d.status='Ganho'
        WHERE ${accounts.sql} AND ${activeClient("a.company")}`).bind(...accounts.args),
      db.prepare(`SELECT date(r.at, '-3 hours') day, count(*) amount
        FROM crm_activities r JOIN crm_deals d ON d.id=r.deal
        WHERE ${deals.sql} AND r.kind IN ('WhatsApp','Ligação','Reunião','E-mail','Nota') AND r.author=?
        AND ((r.at>=? AND r.at<?) OR (r.at>=? AND r.at<?))
        GROUP BY day`).bind(...deals.args, session.id, ...returnWindows),
      db.prepare(`SELECT d.id,d.due date,d.next summary,d.stage,d.monthly,d.once,
        (SELECT max(r.at) FROM crm_activities r WHERE r.deal=d.id AND r.kind IN ('WhatsApp','Ligação','Reunião','E-mail','Nota')) lastContact,COALESCE(c.name,x.name,'Oportunidade') title
        FROM crm_deals d LEFT JOIN crm_companies c ON c.id=d.company LEFT JOIN crm_contacts x ON x.id=d.contact
        WHERE ${deals.sql} AND ${activeClient('d.company')} AND d.status='Aberto' AND d.due<>'' AND d.due<=? AND d.next<>''`)
        .bind(...deals.args, until),
      db.prepare(`SELECT h.deal id,h.date,h."first" summary,c.name title
        FROM crm_handoffs h JOIN crm_deals d ON d.id=h.deal JOIN crm_companies c ON c.id=h.company
        WHERE ${deals.sql} AND ${activeClient("h.company")} AND h.date BETWEEN ? AND ?`).bind(...deals.args, week < day ? week : day, until),
      db.prepare(`SELECT p.id,p.company,c.name title,json_extract(p.data,'$.due') date,
        COALESCE(NULLIF(json_extract(p.data,'$.step'),''),json_extract(p.data,'$.action')) summary
        FROM carteira_decisions p JOIN crm_companies c ON c.id=p.company
        WHERE ${decisions.sql} AND ${activeClient("p.company")} AND json_extract(p.data,'$.status')='Aberta'
        AND json_extract(p.data,'$.due') BETWEEN '0001-01-01' AND ?
        AND NOT EXISTS (SELECT 1 FROM carteira_decisions newer WHERE newer.id=p.id AND newer.version>p.version)`)
        .bind(...decisions.args, until),
      db.prepare(`SELECT e.id,e.brand,json_extract(e.data,'$.title') summary,json_extract(e.data,'$.due') date,
        json_extract(p.data,'$.status') status
        FROM hub_entries p JOIN hub_entries e ON e.brand=p.brand AND e.id=p.id AND e.kind='edition'
          AND e.version=json_extract(p.data,'$.edition')
        WHERE p.kind='piece' AND ${activeItem('piece','p.id','p.brand')} AND p.brand IN (SELECT value FROM json_each(?))
        AND json_extract(p.data,'$.status') NOT IN ('Publicada','Avaliada')
        AND (json_extract(e.data,'$.due') BETWEEN '0001-01-01' AND ? OR json_extract(p.data,'$.status')='Revisão')
        AND NOT EXISTS (SELECT 1 FROM hub_entries newer WHERE newer.brand=p.brand AND newer.kind=p.kind
          AND newer.id=p.id AND newer.version>p.version)`).bind(visibleBrands, until),
      db.prepare(`SELECT t.id,t.title,t.due,t.status,t.company,coalesce(t.projectTitle,c.name,'Pessoal') client
        FROM (${tasks.sql}) t LEFT JOIN crm_companies c ON c.id=t.company
        WHERE t.owner=?
          AND ((t.status<>'Concluída' AND (t.due BETWEEN '0001-01-01' AND ? OR t.status='Bloqueada')) OR (t.status='Concluída' AND t.completed=?))
        ORDER BY (t.status='Concluída'),t.due,t.id LIMIT 5`).bind(...tasks.args, session.id, day, day),
      db.prepare(`SELECT p.id,p.brand,json_extract(e.data,'$.title') title,json_extract(p.data,'$.status') status
        FROM hub_entries p JOIN hub_entries e ON e.brand=p.brand AND e.id=p.id AND e.kind='edition'
          AND e.version=json_extract(p.data,'$.edition')
        WHERE p.kind='piece' AND p.brand IN (SELECT value FROM json_each(?)) AND ${activeItem("piece", "p.id", "p.brand")}
          AND NOT EXISTS (SELECT 1 FROM hub_entries newer WHERE newer.brand=p.brand AND newer.kind=p.kind AND newer.id=p.id AND newer.version>p.version)
        ORDER BY p.version DESC,p.id LIMIT 4`).bind(visibleBrands),
      db.prepare(`SELECT m.id,m.brand,m.title,m.kind FROM creative_materials m
        WHERE m.brand IN (SELECT value FROM json_each(?)) AND ${activeItem("material", "m.id", "m.brand")}
          AND coalesce(json_extract(m.data,'$.knowledge.status'),'')<>'pending_review'
          AND NOT EXISTS (SELECT 1 FROM creative_materials newer WHERE newer.brand=m.brand AND newer.id=m.id AND newer.version>m.version)
        ORDER BY (m.kind='Estudo') DESC,m.created DESC,m.id LIMIT 1`).bind(visibleBrands),
      db.prepare(`WITH recent AS (SELECT a.company,c.name,a.since FROM crm_accounts a JOIN crm_companies c ON c.id=a.company
        WHERE ${accounts.sql} AND ${activeClient("a.company")} ORDER BY a.since DESC,a.company LIMIT 3)
        SELECT r.company id,r.name,count(t.id) total,count(t.id) FILTER (WHERE t.status='Concluída') completed
        FROM recent r LEFT JOIN delivery_tasks t ON t.company=r.company GROUP BY r.company,r.name,r.since ORDER BY r.since DESC,r.company`).bind(...accounts.args),
    ]);
    const names = new Map(brands.map((brand) => [brand.id, brand.name]));
    const items: Commitment[] = [];
    for (const [kind, source] of [["return", crm], ["handoff", handoffs], ["decision", pico], ["piece", pieces]] as const) {
      for (const row of source.results) {
        const id = String(row.id), date = String(row.date || "");
        const href = kind === "piece"
          ? "/conteudo?" + new URLSearchParams({ marca: String(row.brand), vista: "editorial", id })
          : kind === "decision"
            ? "/carteira?" + new URLSearchParams({ vista: "contas", conta: String(row.company) }) + "#decisao-" + id
            : "/crm?" + new URLSearchParams(kind === "return" ? { ficha: id, acao: "retorno" } : { ficha: id, vista: "contas" });
        items.push({
          id, date, href, kind, title: kind === "piece" ? names.get(String(row.brand)) || "Conteúdo" : String(row.title),
          summary: kind === "piece" && row.status === "Revisão" ? "Revisar peça · " + String(row.summary) : String(row.summary),
          review: kind === "piece" && row.status === "Revisão",
          impact: kind === "handoff" || (kind === "return" && (Number(row.monthly) > 0 || Number(row.once) > 0 || /Proposta|Negociação/i.test(String(row.stage))))
            ? "Alto" : kind === "piece" && row.status !== "Revisão" ? "Baixo" : "Médio",
          lastContact: kind === "return" && row.lastContact ? String(row.lastContact).slice(0, 10) : undefined,
        });
      }
    }
    items.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.title.localeCompare(b.title, "pt-BR"));
    const personalGoal = (period: string) => Number(goal.results.find((row) => row.week === period)?.target ?? defaultReturnGoal);
    const target = personalGoal(week);
    const dailyCounts = new Map(returns.results.map((row) => [String(row.day), Number(row.amount)]));
    const series = (start: string) => Array.from({ length: 7 }, (_, index) => {
      const date = offsetDay(start, index);
      return { date, count: dailyCounts.get(date) ?? 0 };
    });
    const total = (entries: Overview["returnsByDay"]) => entries.reduce((sum, { count }) => sum + count, 0);
    const returnsByDay = series(week);
    const count = total(returnsByDay);
    const remaining = personalGoal(currentWeek) - total(series(currentWeek));
    const behindGoal = remaining > 0;
    const daysLate = (date: string) => date ? Math.max(0, (Date.parse(day) - Date.parse(date)) / 86_400_000) : 0;
    const priorities = items.filter((item) => item.review || (item.date && item.date <= soon))
      .map((item) => {
        const urgency: NonNullable<Commitment["urgency"]> = !item.date ? "Revisão" : item.date < day ? "Atrasado" : item.date === day ? "Hoje" : "Em breve";
        const longWait = item.kind === "return" && daysLate(item.lastContact || "") >= 7;
        const impact = { Alto: 30, Médio: 18, Baixo: 5 }[item.impact];
        const time = { Atrasado: 25, Hoje: 17, "Em breve": 4, Revisão: 10 }[urgency];
        const score = impact + time + Math.min(10, daysLate(item.date)) + (longWait ? 6 : 0)
          + (behindGoal && item.kind === "return" ? 8 : 0);
        return { item: { ...item, urgency }, score, longWait };
      }).sort((a, b) => b.score - a.score).slice(0, 5);
    const best = priorities[0];
    const recommendation = best ? { item: best.item, reason: [
      "Impacto " + best.item.impact.toLowerCase(),
      best.item.urgency,
      best.longWait && "último contato há pelo menos 7 dias",
      behindGoal && best.item.kind === "return" && "faltam " + remaining + " retornos para a meta",
    ].filter(Boolean).join(" · ") } : null;
    const clients = Number(book.results[0].clients);
    const overview: Overview = {
      name: String(member.results[0]?.name || ""), clients,
      monthly: clients && book.results[0].monthly === null ? null : Number(book.results[0].monthly || 0),
      returns: count, returnsByDay, goal: target, recommendation, week, end, today: day,
      commitments: items.filter((item) => item.date >= week && item.date <= end),
      priorities: priorities.map(({ item }) => item),
      work: work.results as Overview["work"],
      editorial: editorial.results as Overview["editorial"],
      study: (study.results[0] as Overview["study"]) ?? null,
      activeClients: activeClients.results as Overview["activeClients"],
    };
    return reply({p13Due:await hasPendingSeries(session,await scopedSeries(session)), ...overview, canTrash: session.admin && trashEnabled() });
  } catch {
    return fail("Não foi possível carregar a operação.", 503);
  }
}

const goalChange = z.object({ week: z.string().refine((week) => validDate(week) && monday(week) === week), target: z.number().int().min(1).max(999) }).strict();

export async function PUT(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para ajustar a meta.", 401);
    const change = goalChange.safeParse(await readJsonRequest(request));
    if (!change.success) return fail("Informe uma semana e uma meta entre 1 e 999.");
    const { week, target } = change.data;
    await session.db.prepare(`INSERT INTO workspace_return_goals(member,week,target) VALUES(?,?,?)
      ON CONFLICT(member,week) DO UPDATE SET target=excluded.target`).bind(session.id, week, target).run();
    return reply({ week, target });
  } catch (error) {
    if (error instanceof RequestBodyError) return fail(error.message, error.status);
    return fail("Não foi possível salvar a meta.", 503);
  }
}
