import { experimentAccess } from "../../projetos/access";
import { readJsonRequest, RequestBodyError } from "../../../lib/http-body";
import { z } from "zod";
import { folded } from "../../../lib/sql-search";
import { normalize } from "../../crm/model";
import { radarSeed } from "../../../lib/radar-seed";
import { radarId } from "../../../lib/radar-store";
import { fail, reply, sameOrigin } from "../../conteudo/server";
import { accountScope, canAccessBrand, getCrmMember } from "../../crm/session";
import type { DecisionLink, Experiment } from "../../experimentos/model";

import { activeClient, archiveConflictMessage, isArchiveConflict } from "../../lixeira/server";

export const dynamic = "force-dynamic";
const readDecision = `SELECT p.id,p.company,c.name client,
  coalesce(nullif(json_extract(p.data,'$.step'),''),json_extract(p.data,'$.action')) title`;
const latest = "NOT EXISTS(SELECT 1 FROM carteira_decisions n WHERE n.id=p.id AND n.version>p.version)";
const change = z.object({ experiment: radarId, decision: z.string().uuid(), linked: z.boolean() }).strict();

export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para abrir os experimentos.", 401);
    if (!(await canAccessBrand(session, "eba"))) return fail("Experimentos indisponíveis para esta marca.", 403);
    const { db } = session;
    const scope = accountScope(session, "p.company");
    const params = new URL(request.url).searchParams;
    if (params.get("vista") === "decisoes") {
      const term = normalize((params.get("q") || "").slice(0, 120));
      const page = Number(params.get("pagina") || "1");
      if (!Number.isSafeInteger(page) || page < 1 || page > 100_000) return fail("Página inválida.");
      const rows = await db.prepare(`${readDecision} FROM carteira_decisions p JOIN crm_companies c ON c.id=p.company
        WHERE ${scope.sql} AND ${activeClient("p.company")} AND ${latest} AND instr(${folded("c.name||' '||coalesce(json_extract(p.data,'$.step'),'')||' '||coalesce(json_extract(p.data,'$.reason'),'')||' '||coalesce(json_extract(p.data,'$.action'),'')")},?)>0
        ORDER BY p.version DESC,p.id LIMIT 21 OFFSET ?`).bind(...scope.args, term, (page - 1) * 20).all<DecisionLink>();
      return reply({ rows: rows.results.slice(0, 20), next: rows.results.length > 20 });
    }
    const testsScope=experimentAccess(session,"s.id");
    const linksScope=experimentAccess(session,"x.experiment");
    const [entries, links] = await db.batch<Record<string, unknown>>([
      db.prepare(`SELECT id,collection,revision,CASE WHEN collection='records' THEN json_object('title',json_extract(data,'$.title'))
        ELSE data END data FROM store_entries s WHERE collection IN ('tests','records') AND (collection<>'tests' OR ${testsScope.sql})`).bind(...testsScope.args),
      db.prepare(`${readDecision},x.experiment,NOT (${activeClient("p.company")}) archived FROM experiment_decisions x JOIN carteira_decisions p ON x.decision=p.id AND p.company=x.company
        JOIN crm_companies c ON c.id=p.company WHERE ${scope.sql} AND ${latest} AND ${linksScope.sql} ORDER BY x.linkedAt DESC`).bind(...scope.args,...linksScope.args),
    ]);
    const tests = new Map<string, Experiment>(radarSeed.tests.map((item) => [item.id, { ...item, revision: 0 } as Experiment]));
    const signals = new Map(radarSeed.records.map(({ id, title }) => [id, { id, title }]));
    for (const entry of entries.results) {
      const id = String(entry.id);
      const data = JSON.parse(String(entry.data));
      if (entry.collection === "tests") tests.set(id, { ...data, id, revision: Number(entry.revision) });
      else signals.set(id, { id, title: String(data.title || "Análise") });
    }
    return reply({
      tests: [...tests.values()].sort((a, b) => b.startDate.localeCompare(a.startDate) || a.title.localeCompare(b.title, "pt-BR")),
      signals: [...signals.values()], links: links.results,
    });
  } catch { return fail("Não foi possível carregar os experimentos.", 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para alterar os experimentos.", 401);
    if (!(await canAccessBrand(session, "eba"))) return fail("Experimentos indisponíveis para esta marca.", 403);
    const input = change.safeParse(await readJsonRequest(request));
    if (!input.success) return fail("Selecione um experimento e uma decisão válidos.");
    const { experiment, decision, linked } = input.data;
    const { db } = session;
    const allowed=experimentAccess(session,"store_entries.id");
    if (!radarSeed.tests.some((item) => item.id === experiment) &&
      !(await db.prepare(`SELECT 1 FROM store_entries WHERE collection='tests' AND id=? AND ${allowed.sql}`).bind(experiment,...allowed.args).first()))
      return fail("Experimento indisponível.", 404);
    const scope = accountScope(session, "p.company");
    const row = await db.prepare(`SELECT p.company FROM carteira_decisions p WHERE p.id=? AND ${scope.sql} LIMIT 1`)
      .bind(decision, ...scope.args).first<{ company: string }>();
    const anchored = await db.prepare(`SELECT p.company FROM project_action_origins a JOIN projects p ON p.id=a.project WHERE a.id=? AND a.kind='experiment'`)
      .bind(experiment).first<{company:string|null}>();
    if (!row || anchored && row.company!==anchored.company) return fail("Decisão indisponível.",404);
    if (linked) await db.prepare("INSERT OR IGNORE INTO experiment_decisions(experiment,decision,company,member,linkedAt) VALUES(?,?,?,?,?)")
      .bind(experiment, decision, row.company, session.id, new Date().toISOString()).run();
    else await db.prepare("DELETE FROM experiment_decisions WHERE experiment=? AND decision=? AND company=?")
      .bind(experiment, decision, row.company).run();
    return reply({ ok: true });
  } catch (error) {
    if (isArchiveConflict(error)) return fail(archiveConflictMessage, 409);
    if (error instanceof RequestBodyError) return fail(error.message, error.status);
    return fail("Não foi possível salvar o vínculo da decisão.", 503);
  }
}
