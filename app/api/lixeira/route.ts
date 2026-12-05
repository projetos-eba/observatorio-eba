import { z } from "zod";
import { getCrmMember } from "../../crm/session";
import { fail, fingerprint, reply, sameOrigin } from "../../conteudo/server";
import { readJsonRequest, RequestBodyError } from "../../../lib/http-body";
import { trashKinds, type TrashEntry, type TrashImpact, type TrashTarget } from "../../lixeira/model";
import { activeBrand, isBrandArchived, trashEnabled } from "../../lixeira/server";

export const dynamic = "force-dynamic";

const targetSchema = z.object({
  kind: z.enum(trashKinds),
  scope: z.string().max(246),
  target: z.string().trim().min(1).max(180),
});
const commandSchema = targetSchema.extend({
  command: z.string().uuid(),
  action: z.enum(["archive", "restore"]),
  revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1),
  entityVersion: z.number().int().positive(),
}).strict();
const validTarget = ({ kind, scope }: TrashTarget) =>
  kind === "client" ? scope === "" : scope === "eba" || scope.startsWith("conta:") && scope.length > 6;

const entities = {
  client: "SELECT c.name title,1 entityVersion FROM crm_accounts a JOIN crm_companies c ON c.id=a.company WHERE ''=? AND a.company=?",
  piece: `SELECT json_extract(e.data,'$.title') title,p.version entityVersion FROM hub_entries p
    JOIN hub_entries e ON e.brand=p.brand AND e.kind='edition' AND e.id=p.id AND e.version=json_extract(p.data,'$.edition')
    WHERE p.brand=? AND p.id=? AND p.kind='piece' ORDER BY p.version DESC LIMIT 1`,
  material: "SELECT title,version entityVersion FROM creative_materials WHERE brand=? AND id=? ORDER BY version DESC LIMIT 1",
};

async function impactFor(db: D1Database, item: TrashTarget): Promise<TrashImpact[]> {
  const { scope, target } = item;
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
    if (!session.admin) return fail("A Lixeira é reservada a administradores.", 403);
    const { db } = session;
    const query = new URL(request.url).searchParams;
    if (query.has("id")) {
      const checked = targetSchema.safeParse({
        kind: query.get("tipo"), scope: query.get("marca") ?? "", target: query.get("id"),
      });
      if (!checked.success || !validTarget(checked.data)) return fail("Confira o item.");
      const item = checked.data;
      const [entitiesResult, stateResult] = await db.batch<Record<string, unknown>>([
        db.prepare(entities[item.kind]).bind(item.scope, item.target),
        db.prepare("SELECT revision,action FROM workspace_item_state WHERE kind=? AND scope=? AND target=?")
          .bind(item.kind, item.scope, item.target),
      ]);
      const entity = entitiesResult.results[0];
      if (!entity) return fail("Item indisponível.", 404);
      const state = stateResult.results[0];
      return reply({ ...entity, revision: state?.revision ?? 0, archived: state?.action === "archive", impact: await impactFor(db, item) });
    }

    const kind = query.get("tipo") || "";
    const scope = query.get("marca") || "";
    const page = Number(query.get("pagina") || 1);
    if (kind && !z.enum(trashKinds).safeParse(kind).success || scope.length > 246 ||
      !Number.isSafeInteger(page) || page < 1 || page > 100_000) return fail("Confira os filtros da Lixeira.");

    const [list, brands] = await db.batch<Record<string, unknown>>([
      db.prepare(`SELECT a.kind,a.scope,a.target,a.revision,a.command,a.at,
        COALESCE(member.name,a.author) author,
        CASE a.kind WHEN 'client' THEN client.name
          WHEN 'piece' THEN (SELECT json_extract(e.data,'$.title') FROM hub_entries e
            WHERE e.brand=a.scope AND e.kind='edition' AND e.id=a.target ORDER BY e.version DESC LIMIT 1)
          ELSE (SELECT title FROM creative_materials m WHERE m.brand=a.scope AND m.id=a.target ORDER BY m.version DESC LIMIT 1)
        END title,
        CASE a.kind WHEN 'client' THEN 1
          WHEN 'piece' THEN (SELECT max(version) FROM hub_entries p WHERE p.brand=a.scope AND p.kind='piece' AND p.id=a.target)
          ELSE (SELECT max(version) FROM creative_materials m WHERE m.brand=a.scope AND m.id=a.target)
        END entityVersion,
        CASE a.scope WHEN '' THEN client.name WHEN 'eba' THEN 'EBA Growth' ELSE brand.name END brandName,
        NOT (${activeBrand("a.scope")}) parentArchived
        FROM workspace_archived a
        LEFT JOIN crm_members member ON member.id=a.author
        LEFT JOIN crm_companies client ON a.kind='client' AND client.id=a.target
        LEFT JOIN crm_companies brand ON a.scope='conta:'||brand.id
        WHERE (?='' OR a.kind=?) AND (?='' OR a.scope=? OR a.kind='client' AND 'conta:'||a.target=?)
        ORDER BY a.at DESC,a.command DESC LIMIT 21 OFFSET ?`).bind(kind, kind, scope, scope, scope, (page - 1) * 20),
      db.prepare(`SELECT DISTINCT filters.id,CASE filters.id WHEN 'eba' THEN 'EBA Growth' ELSE c.name END name
        FROM (SELECT CASE WHEN kind='client' THEN 'conta:'||target ELSE scope END id FROM workspace_archived) filters
        LEFT JOIN crm_companies c ON filters.id='conta:'||c.id ORDER BY name,filters.id`),
    ]);
    const entries = (list.results.slice(0, 20) as unknown as Omit<TrashEntry, "archived">[]).map(row => ({
      ...row, archived: true, parentArchived: !!row.parentArchived,
    }));
    return reply({ entries, brands: brands.results, next: list.results.length > 20, enabled: trashEnabled() });
  } catch {
    return fail("Não foi possível carregar a Lixeira.", 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para alterar a Lixeira.", 401);
    if (!session.admin) return fail("A Lixeira é reservada a administradores.", 403);
    if (!trashEnabled()) return fail("As alterações na Lixeira estão temporariamente pausadas.", 503);
    const checked = commandSchema.safeParse(await readJsonRequest(request, 8_192));
    if (!checked.success || !validTarget(checked.data)) return fail("Confira os dados da Lixeira.");
    const command = checked.data;
    const { kind, scope, target, revision, entityVersion, action } = command;
    const { db, id: author } = session;
    const hash = await fingerprint(JSON.stringify(command));
    const receipt = async () => {
      const previous = await db.prepare("SELECT revision,action,author,fingerprint FROM workspace_lifecycle_events WHERE command=?")
        .bind(command.command).first<{ revision: number; action: string; author: string; fingerprint: string }>();
      if (!previous) return null;
      return previous.author === author && previous.fingerprint === hash
        ? reply({ revision: previous.revision, archived: previous.action === "archive" })
        : fail("Identificador de solicitação já usado.", 409);
    };
    const prior = await receipt();
    if (prior) return prior;
    const previousAction = action === "archive" ? "restore" : "archive";
    try {
      const write = await db.prepare(`
        INSERT INTO workspace_lifecycle_events(command,kind,scope,target,revision,action,author,at,fingerprint)
        SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (
          SELECT 1 FROM (${entities[kind]}) entity WHERE entity.entityVersion=?
        ) AND ${activeBrand("?")} AND COALESCE((
          SELECT revision FROM workspace_item_state WHERE kind=? AND scope=? AND target=?
        ),0)=? AND COALESCE((
          SELECT action FROM workspace_item_state WHERE kind=? AND scope=? AND target=?
        ),'restore')=?`)
        .bind(command.command, kind, scope, target, revision + 1, action, author, new Date().toISOString(), hash,
          scope, target, entityVersion, scope, kind, scope, target, revision, kind, scope, target, previousAction)
        .run();
      if (write.meta.changes) return reply({ revision: revision + 1, archived: action === "archive" });
    } catch (error) {
      const replay = await receipt();
      if (replay) return replay;
      throw error;
    }
    const replay = await receipt();
    if (replay) return replay;
    if (!(await db.prepare(entities[kind]).bind(scope, target).first())) return fail("Item indisponível.", 404);
    if (await isBrandArchived(db, scope)) return fail("Restaure primeiro o cliente desta marca.", 409);
    return fail("O item mudou em outra sessão. Reabra a confirmação para conferir o estado atual.", 409);
  } catch (error) {
    if (error instanceof RequestBodyError) return fail(error.message, error.status);
    return fail("Não foi possível alterar a Lixeira. Tente novamente.", 503);
  }
}
