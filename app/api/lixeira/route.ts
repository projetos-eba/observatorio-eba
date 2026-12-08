import { projectAccess } from "../../projetos/access";
import { folded } from "../../../lib/sql-search";
import { normalize } from "../../crm/model";
import { z } from "zod";
import { getCrmMember } from "../../crm/session";
import { fail, fingerprint, reply, sameOrigin } from "../../conteudo/server";
import { readJsonRequest, RequestBodyError } from "../../../lib/http-body";
import { canPurgeKind, personalTrash, trashKinds, type TrashEntry, type TrashImpact, type TrashTarget } from "../../lixeira/model";
import { finishPurge, materialUnused, purgePreview, purgeRecords } from "../../lixeira/purge";
import { activeBrand, isBrandArchived, trashEnabled } from "../../lixeira/server";

export const dynamic = "force-dynamic";

const targetSchema = z.object({
  kind: z.enum(trashKinds),
  scope: z.string().max(246),
  target: z.string().trim().min(1).max(180),
});
const commandSchema = targetSchema.extend({
  command: z.string().uuid(),
  action: z.enum(["archive", "restore", "purge", "resume"]),
  revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1),
  entityVersion: z.number().int().positive(),
}).strict();
const validTarget = ({ kind, scope }: TrashTarget) =>
  personalTrash(kind) ? scope === "" : kind === "client" ? scope === "" : scope === "eba" || scope.startsWith("conta:") && scope.length > 6;

const entities = {
  client: "SELECT c.name title,1 entityVersion FROM crm_accounts a JOIN crm_companies c ON c.id=a.company WHERE ''=? AND a.company=?",
  piece: `SELECT json_extract(e.data,'$.title') title,p.version entityVersion FROM hub_entries p
    JOIN hub_entries e ON e.brand=p.brand AND e.kind='edition' AND e.id=p.id AND e.version=json_extract(p.data,'$.edition')
    WHERE p.brand=? AND p.id=? AND p.kind='piece' ORDER BY p.version DESC LIMIT 1`,
  note: `SELECT coalesce(nullif(trim(json_extract(v.document,'$.title')),''),'Anotação sem título') title,n.revision entityVersion
    FROM space_notes n JOIN space_note_versions v ON v.note=n.id AND v.revision=n.revision WHERE n.owner=? AND n.id=?`,
  capture: "SELECT title,1 entityVersion FROM space_captures WHERE owner=? AND id=?",
  material: "SELECT title,version entityVersion FROM creative_materials WHERE brand=? AND id=? ORDER BY version DESC LIMIT 1",
};

async function impactFor(db: D1Database, item: TrashTarget): Promise<TrashImpact[]> {
  const { scope, target } = item;
  if (personalTrash(item.kind)) return [];
  if (item.kind === "client") {
    const { results } = await db.prepare(`
      SELECT 'negociações abertas' label,(SELECT count(*) FROM crm_deals WHERE company=?1 AND status='Aberto') count
      UNION ALL SELECT 'tarefas em andamento',(SELECT count(*) FROM delivery_tasks WHERE company=?1 AND status<>'Concluída')
      UNION ALL SELECT 'fontes de performance',(SELECT count(*) FROM performance_sources WHERE company=?1)
      UNION ALL SELECT 'peças no Hub',(SELECT count(DISTINCT id) FROM hub_entries WHERE brand='conta:'||?1 AND kind='piece')`)
      .bind(target).all<TrashImpact>();
    return results;
  }
  if (item.kind === "piece") {
    const { results } = await db.prepare(`SELECT 'publicações confirmadas' label,count(DISTINCT id) count
      FROM hub_entries WHERE brand=? AND kind='publication' AND json_extract(data,'$.piece')=?
      AND json_extract(data,'$.published')<>''`).bind(scope, target).all<TrashImpact>();
    return results;
  }
  const { results } = await db.prepare(`
    SELECT 'peças com referência a este material' label,count(DISTINCT e.id) count
    FROM hub_entries e WHERE e.brand=? AND e.kind='edition'
      AND EXISTS (SELECT 1 FROM json_each(e.data,'$.library') r WHERE json_extract(r.value,'$.id')=?)`)
    .bind(scope, target).all<TrashImpact>();
  return results;
}

export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para abrir a Lixeira.", 401);
    const { db } = session;
    const query = new URL(request.url).searchParams;
    if (query.has("id")) {
      const checked = targetSchema.safeParse({
        kind: query.get("tipo"), scope: query.get("marca") ?? "", target: query.get("id"),
      });
      if (!checked.success || !validTarget(checked.data)) return fail("Confira o item.");
      const item = checked.data;
      if (!personalTrash(item.kind) && !session.admin) return fail("Item indisponível.",404);
      if (personalTrash(item.kind)) item.scope = session.id;
      const [entitiesResult, stateResult] = await db.batch<Record<string, unknown>>([
        db.prepare(entities[item.kind]).bind(item.scope, item.target),
        db.prepare("SELECT revision,action FROM workspace_item_state WHERE kind=? AND scope=? AND target=?")
          .bind(item.kind, item.scope, item.target),
      ]);
      const entity = entitiesResult.results[0];
      if (!entity) return fail("Item indisponível.", 404);
      const state = stateResult.results[0];
      return reply({ ...entity, revision: state?.revision ?? 0, archived: state?.action === "archive",
        impact: await impactFor(db, item), ...(state?.action === "archive" && canPurgeKind(item.kind) ? await purgePreview(db,item) : {}) });
    }

    const kind = query.get("tipo") || "";
    const scope = query.get("marca") || "";
    const page = Number(query.get("pagina") || 1);
    if (kind && kind!=="project" && !z.enum(trashKinds).safeParse(kind).success || scope.length > 246 ||
      !Number.isSafeInteger(page) || page < 1 || page > 100_000) return fail("Confira os filtros da Lixeira.");

    const archiveOnly = query.get("vista") === "arquivados";
    const term = normalize((query.get("q") || "").trim().slice(0,100));
    const projectScope = projectAccess(session,"p");
    const [list, brands] = await db.batch<Record<string, unknown>>([
      db.prepare(`WITH entries AS (SELECT a.kind,a.scope,a.target,a.revision,a.command,a.at,a.action='purge' purgePending,
        COALESCE(member.name,a.author) author,
        CASE WHEN a.action='purge' THEN purge.title ELSE CASE a.kind WHEN 'client' THEN client.name
          WHEN 'piece' THEN (SELECT json_extract(e.data,'$.title') FROM hub_entries e
            WHERE e.brand=a.scope AND e.kind='edition' AND e.id=a.target ORDER BY e.version DESC LIMIT 1)
          WHEN 'capture' THEN (SELECT title FROM space_captures WHERE owner=a.scope AND id=a.target)
          WHEN 'note' THEN (SELECT coalesce(nullif(trim(json_extract(v.document,'$.title')),''),'Anotação sem título')
            FROM space_notes n JOIN space_note_versions v ON v.note=n.id AND v.revision=n.revision WHERE n.owner=a.scope AND n.id=a.target)
          ELSE (SELECT title FROM creative_materials m WHERE m.brand=a.scope AND m.id=a.target ORDER BY m.version DESC LIMIT 1)
        END END title,
        CASE a.kind WHEN 'client' THEN 1 WHEN 'capture' THEN 1
          WHEN 'note' THEN coalesce((SELECT revision FROM space_notes WHERE owner=a.scope AND id=a.target),1)
          WHEN 'piece' THEN (SELECT max(version) FROM hub_entries p WHERE p.brand=a.scope AND p.kind='piece' AND p.id=a.target)
          ELSE coalesce((SELECT max(version) FROM creative_materials m WHERE m.brand=a.scope AND m.id=a.target),1)
        END entityVersion,
        CASE WHEN a.kind IN ('note','capture') THEN 'Meu espaço' WHEN a.scope='' THEN client.name WHEN a.scope='eba' THEN 'EBA Growth' ELSE brand.name END brandName,
        NOT (${activeBrand("a.scope")}) parentArchived
        FROM workspace_archived a
        LEFT JOIN workspace_purges purge ON purge.command=a.command
        LEFT JOIN crm_members member ON member.id=a.author
        LEFT JOIN crm_companies client ON a.kind='client' AND client.id=a.target
        LEFT JOIN crm_companies brand ON a.scope='conta:'||brand.id
        WHERE (a.action='archive' OR (?=0 AND purge.finished=0))
        AND ((a.kind IN ('note','capture') AND a.scope=?) OR (a.kind NOT IN ('note','capture') AND ?=1))
        AND (?='' OR a.kind=?) AND (?='' OR a.scope=? OR a.kind='client' AND 'conta:'||a.target=?)
         ), projects_archived AS (
          SELECT 'project' kind,coalesce('conta:'||p.company,'') scope,p.id target,
            p.revision,p.command,p.updated at,0 purgePending,coalesce(m.name,p.owner) author,p.title,p.revision entityVersion,
            coalesce(c.name,'Projeto interno') brandName,0 parentArchived,
            (?=1 OR p.owner=?) manageable
          FROM projects p LEFT JOIN project_events e ON e.command=p.command LEFT JOIN crm_members m ON m.id=e.author
          LEFT JOIN crm_companies c ON c.id=p.company
          WHERE ? AND (?='' OR ?='project') AND p.status='Arquivado' AND (?='' OR 'conta:'||p.company=?) AND ${projectScope.sql}
         ), combined AS (
          SELECT entries.*,1 manageable FROM entries UNION ALL SELECT * FROM projects_archived
         ) SELECT * FROM combined WHERE instr(${folded("coalesce(title,'')")},?)>0
        ORDER BY at DESC,command DESC LIMIT 21 OFFSET ?`).bind(Number(archiveOnly),session.id,Number(session.admin),kind,kind,scope,scope,scope,Number(session.admin),session.id,Number(archiveOnly),kind,kind,scope,scope,...projectScope.args,term,(page - 1) * 20),
      db.prepare(`SELECT DISTINCT filters.id,CASE filters.id WHEN 'eba' THEN 'EBA Growth' ELSE c.name END name
        FROM (SELECT CASE WHEN kind='client' THEN 'conta:'||target ELSE scope END id FROM workspace_archived WHERE kind NOT IN ('note','capture') AND action='archive' AND ?=1) filters
        LEFT JOIN crm_companies c ON filters.id='conta:'||c.id ORDER BY name,filters.id`).bind(Number(session.admin)),
    ]);
    const entries = (list.results.slice(0, 20) as unknown as Omit<TrashEntry, "archived">[]).map(row => ({
      ...row, archived: true, parentArchived: !!row.parentArchived, purgePending: !!row.purgePending,
      scope: personalTrash(row.kind) ? "" : row.scope,
    }));
    return reply({ entries, brands: brands.results, next: list.results.length > 20, enabled: trashEnabled(), admin: session.admin });
  } catch {
    return fail("Não foi possível carregar a Lixeira.", 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para alterar a Lixeira.", 401);
    if (!trashEnabled()) return fail("As alterações na Lixeira estão temporariamente pausadas.", 503);
    const checked = commandSchema.safeParse(await readJsonRequest(request, 8_192));
    if (!checked.success || !validTarget(checked.data)) return fail("Confira os dados da Lixeira.");
    const command = checked.data;
    const {kind,target,revision,entityVersion,action} = command;
    if (!personalTrash(kind) && !session.admin) return fail("Item indisponível.",404);
    const scope = personalTrash(kind) ? session.id : command.scope;
    const item = {kind,scope,target};
    const { db, id: author } = session;
    const hash = await fingerprint(JSON.stringify(command));
    const finish = async () => {
      const result = await finishPurge(db,item);
      return result ? reply(result,result.pending ? 202 : 200) : fail("Item indisponível.",404);
    };
    if ((action === "purge" || action === "resume") && !canPurgeKind(kind)) return fail("Este item pode ser restaurado pela Lixeira.",409);
    if (action === "resume") return finish();
    const receipt = async () => {
      const previous = await db.prepare("SELECT revision,action,author,fingerprint FROM workspace_lifecycle_events WHERE command=?")
        .bind(command.command).first<{ revision: number; action: string; author: string; fingerprint: string }>();
      if (!previous) return null;
      return previous.author === author && previous.fingerprint === hash
        ? previous.action === "purge" ? await finish() : reply({ revision: previous.revision, archived: previous.action === "archive" })
        : fail("Identificador de solicitação já usado.", 409);
    };
    const prior = await receipt();
    if (prior) return prior;
    const previousAction = action === "archive" ? "restore" : "archive";
    const title = action === "purge" ? await db.prepare(entities[kind]).bind(scope,target).first<string>("title") : null;
    const dependencyGuard = action === "purge" && kind === "material";
    try {
      const statement = db.prepare(`${dependencyGuard ? "WITH requested AS (SELECT ? scope, ? target)" : ""}
        INSERT INTO workspace_lifecycle_events(command,kind,scope,target,revision,action,author,at,fingerprint)
        SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (
          SELECT 1 FROM (${entities[kind]}) entity WHERE entity.entityVersion=?
        ) AND ${activeBrand("?")} AND COALESCE((
          SELECT revision FROM workspace_item_state WHERE kind=? AND scope=? AND target=?
        ),0)=? AND COALESCE((
          SELECT action FROM workspace_item_state WHERE kind=? AND scope=? AND target=?
        ),'restore')=? ${kind === "capture" && action === "archive" ? "AND NOT EXISTS (SELECT 1 FROM space_conversions x WHERE x.capture=? AND x.completed=0)" : ""} ${dependencyGuard ? 'AND ' + materialUnused : ''}`)
        .bind(...(dependencyGuard ? [scope,target] : []),command.command, kind, scope, target, revision + 1, action, author, new Date().toISOString(), hash,
          scope, target, entityVersion, personalTrash(kind) ? "" : scope, kind, scope, target, revision, kind, scope, target, previousAction, ...(kind === "capture" && action === "archive" ? [target] : []));
      if (action === "purge") {
        const [write] = await db.batch([statement,...purgeRecords(db,item,command.command,title || "Item sem título")]);
        if (write.meta.changes) return finish();
      } else if ((await statement.run()).meta.changes) return reply({ revision: revision + 1, archived: action === "archive" });
    } catch (error) {
      const replay = await receipt();
      if (replay) return replay;
      throw error;
    }
    const replay = await receipt();
    if (replay) return replay;
    if (!(await db.prepare(entities[kind]).bind(scope, target).first())) return fail("Item indisponível.", 404);
    if (kind === "capture" && action === "archive" && await db.prepare("SELECT 1 FROM space_conversions WHERE capture=? AND completed=0").bind(target).first())
      return fail("Conclua a organização desta captura antes de movê-la para a Lixeira.",409);
    if (dependencyGuard && (await purgePreview(db,item)).blocked) return fail("Este material ainda está vinculado a uma peça ou outro material.",409);
    if (!personalTrash(kind) && await isBrandArchived(db, scope)) return fail("Restaure primeiro o cliente desta marca.", 409);
    return fail("O item mudou em outra sessão. Reabra a confirmação para conferir o estado atual.", 409);
  } catch (error) {
    if (error instanceof RequestBodyError) return fail(error.message, error.status);
    return fail("Não foi possível alterar a Lixeira. Tente novamente.", 503);
  }
}
