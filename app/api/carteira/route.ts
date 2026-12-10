import { completedInvestigation,PerformanceError } from "../../performance/p12-server";
import { accountMinute, linkMinuteDecision } from "../../carteira/p10-server";
import { priorityLevels } from "../../carteira/p10-model";
import { z } from "zod";
import { accountScope, canAccessBrand, getCrmMember, type WorkspaceSession } from "../../crm/session";
import { fingerprint } from "../../conteudo/server";
import { radarSeed } from "../../../lib/radar-seed";
import {
  actions,
  agenda,
  monday,
  niches,
  outcomes,
  pico,
  profileFor,
  suggestions,
  today,
  type Account,
  type Contract,
  type Portfolio,
  type Signal,
  type Minutes,
  type Decision,
} from "../../carteira/model";
import { measureIssue, validDate } from "../../carteira/csv";

import { activeClient, archiveConflictMessage, isArchiveConflict, trashEnabled } from "../../lixeira/server";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, status = 400) => reply({ error }, status);
const id = z.string().trim().min(1).max(240),
  short = z.string().trim().max(240);
const note = z.string().trim().min(1).max(3000),
  optionalNote = z.string().trim().max(3000);
const date = z.string().refine(validDate);
const dateOrEmpty = z.union([date, z.literal("")]);
const stage = z.enum(pico);
const count = z.number().int().min(0).max(1e9).nullable();
const measure = z.object({
  company: id,
  week: date,
  counts: z.tuple([count, count, count, count]),
  source: id,
});
const changes = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("profile"),
    company: id,
    owner: id,
    niche: z.enum(niches),
    metric: z.number().int().min(0).max(3),
    target: z.number().min(0).max(100),
    stage,
    diagnosis: z.object({
      Posicionar: optionalNote,
      Impulsionar: optionalNote,
      Converter: optionalNote,
      Otimizar: optionalNote,
    }),
  }),
  z.object({
    kind: z.literal("measure"),
    rows: z.array(measure).min(1).max(50),
  }),
  z.object({
    kind: z.literal("decision"),
    company: id,
    stage,
    action: z.enum(actions),
    reason: note,
    evidence: note,
    step: optionalNote,
    owner: short,
    due: dateOrEmpty,
    radarId: short,
    title: short.optional(),
    priority: z.enum(priorityLevels).optional(),
    impact: short.optional(),
    deadline: dateOrEmpty.optional(),
    minute: z.string().uuid().optional(),
    performance: z.object({ id:z.string().regex(/^alert-[0-9a-f]{44}$/),revision:z.number().int().positive() }).strict().optional(),
    measurement: z.object({ week: date, version: z.number().int().positive() }).strict().optional(),
  }),
  z.object({
    kind: z.literal("review"),
    id: z.string().uuid(),
    priorVersion: z.number().int().positive().optional(),
    minute: z.string().uuid().optional(),
    outcome: z.enum(outcomes),
    note,
    step: optionalNote,
    owner: short,
    due: dateOrEmpty,
  }),
  z.object({
    kind: z.literal("link"),
    company: id,
    signal: id,
    linked: z.boolean(),
  }),
  z.object({ kind: z.literal("include"), company: id, week: date }),
  z.object({
    kind: z.literal("close"),
    week: date,
    participants: z.array(id).min(1).max(50),
    items: z
      .array(
        z.object({ company: id, disposition: z.enum(["Discutido", "Adiado"]) }),
      )
      .min(1)
      .max(500),
  }),
]);
const request = z.object({
  id: z.string().uuid(),
  version: z.number().int().nonnegative(),
  change: changes,
});

function radarSignals(entries: { id: string; data: string }[]): Signal[] {
  const rows = new Map<string, Record<string, unknown>>(
    radarSeed.records.map((row) => [row.id, row]),
  );
  for (const entry of entries) rows.set(entry.id, JSON.parse(entry.data));
  return Array.from(rows).flatMap(([id, row]) => {
    const stage =
      typeof row.stage === "string"
        ? pico.find((stage) => stage === row.stage)
        : undefined;
    if (row.status !== "Analisado" || !stage || typeof row.title !== "string")
      return [];
    const field = (key: string) =>
      typeof row[key] === "string" ? String(row[key]) : "";
    const url = field("url");
    return [
      {
        id,
        title: row.title,
        stage,
        niches: Array.isArray(row.niches)
          ? row.niches.filter((n): n is string => typeof n === "string")
          : [],
        source: field("source"),
        url: /^https?:\/\//i.test(url) ? url : "",
        date: field("sourceDate") || field("date"),
        impact: field("impact"),
        summary: field("why") || field("summary"),
      },
    ];
  });
}
async function portfolio(session: WorkspaceSession, requested = ""): Promise<Portfolio> {
  const { db, id: me } = session;
  const hasRadar = await canAccessBrand(session, "eba");
  function scoped(sql: string, field: string, order = "") {
    const scope = accountScope(session, field);
    return db.prepare(sql + ` WHERE (${scope.sql}) AND (${activeClient(field)} OR ${field}=?)` + order).bind(...scope.args, requested);
  }
  const minuteScope = accountScope(session, "json_extract(item.value,'$.company')");
  const [
    revision,
    accounts,
    contracts,
    members,
    profiles,
    measurements,
    decisions,
    manual,
    minutes,
    signals,
  ] = await db.batch<Record<string, unknown>>([
    db.prepare(
      "SELECT COALESCE(MAX(version),0) AS version FROM carteira_commands",
    ),
    scoped("SELECT a.company,a.since,c.name,(SELECT at FROM workspace_archived_clients ac WHERE ac.company=a.company) archivedAt FROM crm_accounts a JOIN crm_companies c ON a.company=c.id", "a.company", " ORDER BY c.name"),
    scoped("SELECT h.company,h.deal AS id,h.scope,h.terms,d.goal,h.first,h.date,h.lead,d.proposalUrl FROM crm_handoffs h JOIN crm_deals d ON d.id=h.deal", "h.company", " ORDER BY d.updated DESC,h.deal"),
    db.prepare("SELECT id,name FROM crm_members ORDER BY name"),
    scoped("SELECT data FROM carteira_profiles", "carteira_profiles.company"),
    scoped("SELECT m.company,m.week,m.version,m.data FROM carteira_measures m JOIN " +
      "(SELECT company,week,MAX(version) AS version FROM carteira_measures GROUP BY company,week) v USING(company,week,version)",
      "m.company", " ORDER BY m.version DESC"),
    scoped("SELECT d.id,d.company,d.version,d.data FROM carteira_decisions d JOIN " +
      "(SELECT id,MAX(version) AS version FROM carteira_decisions GROUP BY id) v USING(id,version)",
      "d.company", " ORDER BY d.version DESC"),
    scoped("SELECT company,week FROM carteira_agenda", "carteira_agenda.company"),
    session.admin ? db.prepare("SELECT week,data FROM carteira_minutes ORDER BY week DESC") :
      db.prepare(`SELECT week,json_set(data,'$.items',json((SELECT json_group_array(json(item.value))
        FROM json_each(data,'$.items') item WHERE ${minuteScope.sql})), '$.participants',json('[]')) data
        FROM carteira_minutes ORDER BY week DESC`).bind(...minuteScope.args),
    db.prepare("SELECT id,data FROM store_entries WHERE ? AND collection='records'").bind(Number(hasRadar)),
  ]);
  const contractMap = new Map<string, Contract[]>();
  for (const { company, ...contract } of contracts.results as (Contract & {
    company: string;
  })[]) {
    const linked = contractMap.get(company) || [];
    linked.push(contract);
    contractMap.set(company, linked);
  }
  const unpack = <T>(rows: Record<string, unknown>[]) =>
    rows.map(
      ({ data, ...keys }) => ({ ...JSON.parse(String(data)), ...keys }) as T,
    );
  return {
    canClose: session.admin,
    canTrash: session.admin && trashEnabled(),
    version: Number(revision.results[0].version),
    me,
    accounts: (accounts.results as Omit<Account, "contracts">[]).map((a) => ({
      ...a,
      contracts: contractMap.get(a.company) || [],
    })),
    members: members.results as Portfolio["members"],
    profiles: unpack(profiles.results),
    measurements: unpack(measurements.results),
    decisions: unpack(decisions.results),
    manual: manual.results as Portfolio["manual"],
    minutes: unpack(minutes.results),
    signals: hasRadar ? radarSignals(signals.results as { id: string; data: string }[]) : [],
  };
}
async function customerRecord(session: WorkspaceSession, query: URLSearchParams) {
  const type = z.enum(["medicao", "decisao"]).safeParse(query.get("registro"));
  const company = id.safeParse(query.get("conta"));
  const version = Number(query.get("versao"));
  if (!type.success || !company.success || !Number.isSafeInteger(version) || version < 1)
    return fail("Registro da conta inválido.");
  const measuring = type.data === "medicao";
  const key = (measuring ? date : z.string().uuid()).safeParse(query.get("chave"));
  if (!key.success) return fail("Referência inválida.");
  const scope = accountScope(session, "r.company");
  const table = measuring ? "carteira_measures" : "carteira_decisions";
  const column = measuring ? "week" : "id";
  const row = await session.db.prepare(`SELECT r.data,r.company,r.version,r.${column} FROM ${table} r
    WHERE r.company=? AND r.${column}=? AND r.version=? AND ${scope.sql}`)
    .bind(company.data, key.data, version, ...scope.args).first<{ data: string }>();
  if (!row) return fail("Registro indisponível.", 404);
  const { data, ...fields } = row;
  return reply({ ...JSON.parse(data), ...fields });
}

async function customerHistory(session: WorkspaceSession, query: URLSearchParams) {
  const company = id.safeParse(query.get("linha"));
  const page = Number(query.get("pagina") || 1);
  if (!company.success || !Number.isSafeInteger(page) || page < 1 || page > 10000)
    return fail("Filtro de histórico inválido.");
  const scope = accountScope(session, "a.company");
  if (!await session.db.prepare("SELECT 1 FROM crm_accounts a WHERE a.company=? AND " + scope.sql)
    .bind(company.data, ...scope.args).first()) return fail("Conta indisponível.", 404);
  const { results } = await session.db.prepare(`
    SELECT 'crm' kind,e.id,e.deal record,e.revision version,e.at,e.author,
      CASE e.kind WHEN 'Venda ganha' THEN 'Proposta aceita e passagem para atendimento' ELSE e.kind END title
    FROM crm_activities e JOIN crm_deals d ON d.id=e.deal WHERE d.company=?
    UNION ALL
    SELECT 'medicao',m.week,m.week,m.version,json_extract(m.data,'$.at'),json_extract(m.data,'$.author'),'Medição registrada'
    FROM carteira_measures m WHERE m.company=?
    UNION ALL
    SELECT 'decisao',p.id,p.id,p.version,json_extract(p.data,'$.at'),json_extract(p.data,'$.author'),
      CASE WHEN json_type(p.data,'$.review')='object' THEN 'Decisão PICO revisada' ELSE 'Decisão PICO registrada' END
    FROM carteira_decisions p WHERE p.company=?
    ORDER BY at DESC,version DESC,kind,id LIMIT 16 OFFSET ?`)
    .bind(company.data, company.data, company.data, (page - 1) * 15).all();
  return reply({ entries: results.slice(0, 15), next: results.length > 15 });
}

export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session)
      return fail("Entre com sua conta para acessar a Carteira.", 401);
    const query = new URL(request.url).searchParams;
    if (query.has("registro")) return await customerRecord(session, query);
    if (query.has("linha")) return await customerHistory(session, query);
    if (query.has("historico")) {
      const kind = query.get("historico"), filter = id.safeParse(query.get("filtro"));
      const page = Number(query.get("pagina") || 1);
      if (!["decisao", "medicao"].includes(kind || "") || !filter.success || !Number.isInteger(page) || page < 1 || page > 1000)
        return fail("Filtro de histórico inválido.");
      const decisions = kind === "decisao";
      const scope = accountScope(session, "h.company");
      const sql = decisions
        ? "SELECT h.data,h.version FROM carteira_decisions h WHERE h.id=?"
        : "SELECT h.data,h.week,h.version FROM carteira_measures h WHERE h.company=? AND EXISTS(" +
          "SELECT 1 FROM carteira_measures n WHERE n.company=h.company AND n.week=h.week AND n.version>h.version)";
      const { results } = await session.db.prepare(sql + " AND " + scope.sql + " ORDER BY version DESC LIMIT 16 OFFSET ?")
        .bind(filter.data, ...scope.args, (page - 1) * 15).all<{ data: string; version: number; week?: string }>();
      return reply({ entries: results.slice(0, 15).map(({ data, ...metadata }) =>
        ({ ...JSON.parse(data), ...metadata })), next: results.length > 15 });
    }
    return reply(await portfolio(session, id.safeParse(query.get("conta")).data ?? ""));
  } catch {
    return fail("Não foi possível carregar a Carteira.", 503);
  }
}

export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return fail("Origem inválida.", 403);
  if (
    req.headers.get("content-type")?.split(";")[0].trim() !== "application/json"
  )
    return fail("Formato inválido.", 415);
  const raw = await req.text();
  if (raw.length > 100_000)
    return fail("O pedido excede o tamanho permitido.", 413);
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return fail("Pedido inválido.");
  }
  const parsed = request.safeParse(input);
  if (!parsed.success)
    return fail("Confira os campos do formulário, incluindo datas e valores.");
  const { id, version, change } = parsed.data;
  try {
    const session = await getCrmMember();
    if (!session)
      return fail("Entre com sua conta para acessar a Carteira.", 401);
    const { db, id: author } = session;
    const hash = await fingerprint(JSON.stringify(parsed.data));
    const receipt = async () => {
      const found = await db
        .prepare(
          "SELECT version,author,fingerprint FROM carteira_commands WHERE id=?",
        )
        .bind(id)
        .first<{ version: number; author: string; fingerprint: string }>();
      return found
        ? found.author === author && found.fingerprint === hash
          ? reply({ version: found.version })
          : fail("O identificador já foi usado por outro pedido.", 409)
        : null;
    };
    const previous = await receipt();
    if (previous) return previous;
    if ("company" in change && await db.prepare("SELECT 1 FROM workspace_archived_clients WHERE company=?").bind(change.company).first())
      return fail(archiveConflictMessage, 409);
    const data = await portfolio(session);
    if (data.version !== version)
      return (
        (await receipt()) ||
        fail(
          "A Carteira mudou em outra sessão. Atualize e confira os novos dados.",
          409,
        )
      );
    const seq = version + 1,
      day = today(),
      week = monday(day),
      at = new Date().toISOString(),
      statements: D1PreparedStatement[] = [];
    const member = (id: string) => data.members.find((m) => m.id === id);
    const account = (company: string) =>
      data.accounts.some((a) => a.company === company);
    const currentProfile =
      "company" in change ? profileFor(data, change.company) : undefined;
    const push = (sql: string, ...params: (string | number)[]) => {
      statements.push(db.prepare(sql).bind(...params));
    };
    const saveProfile = (
      company: string,
      profile: Portfolio["profiles"][number],
    ) =>
      push(
        "INSERT INTO carteira_profiles(company,data) VALUES(?,?) ON CONFLICT(company) DO UPDATE SET data=excluded.data",
        company,
        JSON.stringify(profile),
      );
    const saveDecision = (decision: Decision) =>
      push(
        "INSERT INTO carteira_decisions(id,company,version,data) VALUES(?,?,?,?)",
        decision.id,
        decision.company,
        seq,
        JSON.stringify(decision),
      );
    const meeting = data.minutes.some((m) => m.week === week) ? "" : week;

    if ("company" in change && !account(change.company))
      return fail("A conta ainda não está na carteira de vendas ganhas.");
    switch (change.kind) {
      case "profile": {
        const { kind, ...fields } = change;
        if (!member(fields.owner)) return fail("Escolha uma pessoa da equipe.");
        if (
          currentProfile?.niche !== fields.niche &&
          data.measurements.some((m) => m.company === fields.company)
        )
          return fail(
            "O modelo de funil já está em uso nas medições desta conta.",
          );
        saveProfile(fields.company, {
          ...fields,
          radarIds: currentProfile?.radarIds || [],
        });
        break;
      }
      case "measure": {
        const seen = new Set<string>();
        for (const row of change.rows) {
          const issue = measureIssue(row, data);
          if (issue) return fail(issue);
          const key = row.company + "\n" + row.week;
          if (seen.has(key))
            return fail("Há medições duplicadas para a mesma conta e semana.");
          seen.add(key);
        }
        for (const { company, week, counts, source } of change.rows)
          push(
            "INSERT INTO carteira_measures(company,week,version,data) VALUES(?,?,?,?)",
            company,
            week,
            seq,
            JSON.stringify({ counts, source, author, at }),
          );
        break;
      }
      case "decision": {
        const { kind: _kind, minute, ...fields } = change,
          closed = fields.action === "Arquivar";
        void _kind;
        if (!currentProfile)
          return fail("Configure a conta antes de registrar uma decisão.");
        if (!closed && (!member(fields.owner) || !fields.step || !fields.due))
          return fail("Informe próximo passo, responsável e data de revisão.");
        if (
          fields.radarId &&
          !data.signals.some((s) => s.id === fields.radarId)
        )
          return fail("Escolha uma análise concluída do Radar.");
        if (fields.measurement && !(await db.prepare(
          "SELECT 1 FROM carteira_measures WHERE company=? AND week=? AND version=?",
        ).bind(fields.company, fields.measurement.week, fields.measurement.version).first()))
          return fail("A versão da medição está indisponível para esta conta.");
        if (fields.performance) {
          if (closed) return fail("A proposta deve ficar aberta para revisão.");
          await completedInvestigation(session,fields.company,fields.performance.id,fields.performance.revision);
          if (await db.prepare("SELECT 1 FROM performance_pico_links WHERE company=? AND investigation=?")
            .bind(fields.company,fields.performance.id).first()) return fail("Esta investigação já tem uma decisão PICO.",409);
        }
        if (minute && !(await accountMinute(session, fields.company, minute)))
          return fail("Ata indisponível para esta conta.", 404);
        saveDecision({
          ...fields,
          id,
          author,
          at,
          version: seq,
          meeting,
          status: closed ? "Encerrada" : "Aberta",
          ...(closed ? { step: "", owner: "", due: "" } : {}),
        });
        if (fields.performance) push("INSERT INTO performance_pico_links(company,investigation,revision,decision,version) VALUES(?,?,?,?,?)",
          fields.company,fields.performance.id,fields.performance.revision,id,seq);
        if (minute) statements.push(linkMinuteDecision(db, minute, id, seq));
        break;
      }
      case "review": {
        const prior = data.decisions.find((d) => d.id === change.id);
        if (!prior || prior.status !== "Aberta" || (change.priorVersion && prior.version !== change.priorVersion))
          return fail("Esta decisão já foi encerrada.", 409);
        if (change.minute && !(await accountMinute(session, prior.company, change.minute)))
          return fail("Ata indisponível para esta conta.", 404);
        const closed = change.outcome === "Encerrar";
        if (!closed && (!member(change.owner) || !change.step || !change.due))
          return fail("Informe o próximo passo e a nova revisão.");
        saveDecision({
          ...prior,
          ...(!closed
            ? { step: change.step, owner: change.owner, due: change.due }
            : {}),
          version: seq,
          author,
          at,
          meeting,
          status: closed ? "Encerrada" : "Aberta",
          review: { outcome: change.outcome, note: change.note },
        });
        if (change.minute) statements.push(linkMinuteDecision(db, change.minute, prior.id, seq));
        break;
      }
      case "link": {
        if (!currentProfile)
          return fail("Configure a conta antes de relacionar uma análise.");
        if (
          change.linked &&
          !suggestions(data, currentProfile).some((s) => s.id === change.signal)
        )
          return fail("A análise não corresponde mais a esta conta.");
        const radarIds = currentProfile.radarIds.filter(
          (x) => x !== change.signal,
        );
        if (change.linked) radarIds.push(change.signal);
        saveProfile(change.company, { ...currentProfile, radarIds });
        break;
      }
      case "include":
        if (change.week !== meeting)
          return fail("A pauta desta semana já está fechada ou mudou.", 409);
        push(
          "INSERT OR IGNORE INTO carteira_agenda(week,company) VALUES(?,?)",
          week,
          change.company,
        );
        break;
      case "close": {
        if (!session.admin) return fail("O fechamento da pauta exige um administrador.", 403);
        if (change.week !== meeting)
          return fail("A pauta desta semana já está fechada ou mudou.", 409);
        const live = agenda(data, week, day);
        const choices = new Map(
          change.items.map((item) => [item.company, item.disposition]),
        );
        if (
          !live.length ||
          choices.size !== change.items.length ||
          live.length !== choices.size ||
          live.some((i) => !choices.has(i.company))
        )
          return fail(
            "A pauta mudou. Confira todos os itens antes de fechar.",
            409,
          );
        const participants = Array.from(new Set(change.participants)).map(
          member,
        );
        if (participants.some((p) => !p))
          return fail("Escolha participantes da equipe.");
        if (
          live.some(
            (i) =>
              choices.get(i.company) === "Discutido" &&
              !i.decisions.some((d) => d.meeting === week),
          )
        )
          return fail(
            "Registre uma decisão ou revisão nesta semana para cada conta discutida.",
          );
        const minutes: Minutes = {
          week,
          at,
          author: member(author)?.name || author,
          participants: participants.map((p) => p!.name),
          items: live.map(
            ({
              company,
              name,
              stage,
              reasons,
              observation,
              decisions,
              measurement,
              prior,
              profile,
            }) => ({
              company,
              name,
              stage,
              reasons,
              observation,
              disposition: choices.get(company)!,
              decisions: decisions.filter(
                (d) => d.meeting === week || d.status === "Aberta",
              ),
              measurement,
              prior,
              profile,
            }),
          ),
        };
        push(
          "INSERT INTO carteira_minutes(week,data) VALUES(?,?)",
          week,
          JSON.stringify(minutes),
        );
        break;
      }
    }
    try {
      await db.batch([
        db
          .prepare(
            "INSERT INTO carteira_commands(version,id,author,fingerprint) VALUES(?,?,?,?)",
          )
          .bind(seq, id, author, hash),
        ...statements,
      ]);
    } catch (error) {
      const replay = await receipt();
      if (replay) return replay;
      if (/unique|constraint/i.test(String(error)))
        return fail(
          "A Carteira mudou em outra sessão. Atualize e confira os novos dados.",
          409,
        );
      throw error;
    }
    return reply({ version: seq });
  } catch (error) {
    if (error instanceof PerformanceError) return fail(error.message,error.status);
    if (isArchiveConflict(error)) return fail(archiveConflictMessage, 409);
    return fail("Não foi possível salvar a alteração. Tente novamente.", 503);
  }
}
