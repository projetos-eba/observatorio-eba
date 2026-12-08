import { latestRows } from "../conteudo/biblioteca/server";
import { brandsFor } from "../conteudo/server";
import { normalize } from "../crm/model";
import { accountScope, dealScope, type WorkspaceSession } from "../crm/session";
import { activeClient, activeItem } from "../lixeira/server";
import { noteAccess } from "../meu-espaco/server";
import { captureHref, noteHref } from "../meu-espaco/model";
import { folded } from "../../lib/sql-search";
import { recordKinds, recordLabels, type RecordKind, type RecordRef, type WorkspaceRecord } from "./records";

type Row = { id: string; scope: string; title: string | null; detail: string | null; body: string | null; context: string; favorite: number; opened: string | null };
type Source = { id: string; scope?: string; title: string; detail?: string; body: string; context?: string; from: string; where: string; args?: unknown[] };
const latest = (table: string, alias: string, key: string) =>
  `NOT EXISTS (SELECT 1 FROM ${table} newer WHERE ${key} AND newer.version>${alias}.version)`;
const clean = (value: string | null, length: number) => (value ?? "").replace(/\s+/g, " ").trim().slice(0, length);

async function sources(session: WorkspaceSession, kinds: readonly RecordKind[]) {
  const { id } = session;
  const accounts = accountScope(session, "a.company");
  const decisions = accountScope(session, "p.company");
  const tasks = accountScope(session, "t.company");
  const deals = dealScope(session, "d");
  const brands = kinds.some(kind => kind === "material" || kind === "piece")
    ? (await brandsFor(session)).filter(brand => brand.active && !brand.archivedAt).map(brand => brand.id) : [];
  const brandArgs = [JSON.stringify(brands)];
  const noteTitle = "json_extract(v.document,'$.title')";
  const noteExcerpt = `coalesce(nullif(json_extract(v.document,'$.summary'),''),(
    SELECT coalesce(json_extract(block.value,'$.text'),json_extract(block.value,'$.items[0].text'))
    FROM json_each(v.document,'$.sections') section, json_each(section.value,'$.blocks') block
    WHERE json_extract(block.value,'$.text') IS NOT NULL OR json_extract(block.value,'$.items[0].text') IS NOT NULL LIMIT 1
  ),'')`;
  return {
    note: { id:"n.id", title:`coalesce(nullif(trim(${noteTitle}),''),'Anotação sem título')`,
      detail:noteExcerpt, body:"v.search", from:"space_notes n JOIN space_note_versions v ON v.note=n.id AND v.revision=n.revision",
      where:noteAccess("n"), args:[id,id] },
    capture: { id:"c.id", title:"c.title", detail:"c.body", body:"c.search", from:"space_captures c",
      where:`c.owner=? AND c.archived_at IS NULL AND ${activeItem("capture","c.id","c.owner")}`, args:[id] },
    client: { id:"a.company", title:"c.name", body:folded("c.name"),
      from:"crm_accounts a JOIN crm_companies c ON c.id=a.company", where:`${accounts.sql} AND ${activeClient("a.company")}`, args:accounts.args },
    deal: { id:"d.id", title:"coalesce(c.name,x.name,'Oportunidade')", detail:"d.service", body:folded("coalesce(c.name,'')||' '||coalesce(x.name,'')||' '||d.service||' '||d.next||' '||d.stage"),
      from:"crm_deals d LEFT JOIN crm_companies c ON c.id=d.company LEFT JOIN crm_contacts x ON x.id=d.contact",
      where:`${deals.sql} AND ${activeClient("d.company")}`, args:deals.args },
    decision: { id:"p.id", title:"coalesce(nullif(json_extract(p.data,'$.step'),''),json_extract(p.data,'$.action'))",
      detail:"json_extract(p.data,'$.reason')", body:folded("c.name||' '||coalesce(json_extract(p.data,'$.action'),'')||' '||coalesce(json_extract(p.data,'$.step'),'')||' '||coalesce(json_extract(p.data,'$.reason'),'')"),
      context:"p.company", from:"carteira_decisions p JOIN crm_companies c ON c.id=p.company",
      where:`${decisions.sql} AND ${activeClient("p.company")} AND ${latest("carteira_decisions","p","newer.id=p.id")}`,args:decisions.args },
    piece: { id:"p.id", scope:"p.brand", title:"json_extract(e.data,'$.title')", detail:"json_extract(e.data,'$.format')",
      body:folded("coalesce(json_extract(e.data,'$.title'),'')||' '||coalesce(json_extract(e.data,'$.format'),'')||' '||coalesce(json_extract(e.data,'$.brief'),'')||' '||coalesce(json_extract(e.data,'$.summary'),'')||' '||coalesce(json_extract(e.data,'$.tags'),'')"),
      from:"hub_entries p JOIN hub_entries e ON e.brand=p.brand AND e.id=p.id AND e.kind='edition' AND e.version=json_extract(p.data,'$.edition')",
      where:`p.kind='piece' AND ${activeItem("piece","p.id","p.brand")} AND p.brand IN (SELECT value FROM json_each(?)) AND ${latest("hub_entries","p","newer.brand=p.brand AND newer.kind=p.kind AND newer.id=p.id")}`,args:brandArgs },
    material: { id:"m.id", scope:"m.brand", title:"m.title", detail:"coalesce(json_extract(m.data,'$.summary'),m.kind)", body:"m.search",
      from:"creative_materials m", where:`${latestRows} AND ${activeItem("material","m.id","m.brand")} AND m.brand IN (SELECT value FROM json_each(?))`, args:brandArgs },
    task: { id:"t.id", title:"t.title", detail:"t.status", body:folded("t.title||' '||t.kind||' '||t.status"),
      from:"delivery_tasks t", where:`${tasks.sql} AND ${activeClient("t.company")}`,args:tasks.args },
  } satisfies Record<RecordKind, Source>;
}

function visibleSql(source: Source) {
  return `SELECT ${source.id} id,${source.scope ?? "''"} scope,${source.title} title,
    substr(${source.detail ?? "''"},1,320) detail,${source.body} body,${source.context ?? "''"} context
    FROM ${source.from} WHERE ${source.where}`;
}

function withPreferences(source: Source, kind: RecordKind) {
  return `SELECT v.*,coalesce(${kind === "note" ? "p.favorite" : "b.favorite"},0) favorite,b.opened
    FROM (${visibleSql(source)}) v
    LEFT JOIN workspace_bookmarks b ON b.member=? AND b.kind='${kind}' AND b.scope=v.scope AND b.target=v.id
    ${kind === "note" ? "LEFT JOIN space_note_preferences p ON p.member=? AND p.note=v.id" : ""}`;
}

const synonyms = [
  ["nota", "notas", "anotacao", "anotacoes"],
  ["cliente", "clientes", "conta", "contas"],
  ["estudo", "estudos", "referencia", "referencias"],
  ["tarefa", "tarefas", "atividade", "atividades"],
  ["pauta", "pautas", "editorial"],
] as const;
export function searchTerms(query: string) {
  return [...new Set(query.split(/\s+/).filter(Boolean))].slice(0, 8)
    .map(word => synonyms.find(group => (group as readonly string[]).includes(word)) ?? [word]);
}

function record(kind: RecordKind, row: Row): WorkspaceRecord {
  const { id, scope, context } = row;
  const path = (base: string, params: Record<string,string>) => base + "?" + new URLSearchParams(params);
  const account = (company: string) => path("/carteira",{vista:"contas",conta:company});
  const href = {
    note: () => noteHref(id), capture: () => captureHref(id), client: () => account(id),
    deal: () => path("/crm",{ficha:id}), decision: () => account(context) + "#decisao-" + encodeURIComponent(id),
    piece: () => path("/conteudo",{marca:scope,vista:"editorial",id}),
    material: () => path("/conteudo",{marca:scope,vista:"biblioteca",id}),
    task: () => path("/execucao",{tarefa:id}),
  }[kind]();
  return { kind, id, scope, title: clean(row.title,240) || recordLabels[kind], excerpt: clean(row.detail,240), href, favorite:!!row.favorite };
}

const preferenceArgs = (session: WorkspaceSession, kind: RecordKind) =>
  kind === "note" ? [session.id,session.id] : [session.id];

export async function globalSearch(session: WorkspaceSession, term: string, only?: RecordKind) {
  const kinds = only ? [only] : recordKinds;
  const available = await sources(session,kinds);
  const options = JSON.stringify(searchTerms(term));
  const title = "normalized.normalized_title";
  const results = await session.db.batch<Row>(kinds.map(kind => {
    const source = available[kind];
    const content = `normalized.id||' '||${title}||' '||coalesce(normalized.body,'')||' '||'${normalize(recordLabels[kind])}'`;
    const ranking = `CASE WHEN lower(normalized.id)=?1 THEN 0 WHEN ${title}=?1 THEN 1
      WHEN instr(${title},?1)=1 OR instr(lower(normalized.id),?1)=1 THEN 2 WHEN instr(${content},?1)>0 THEN 3 ELSE 4 END`;
    const filters = `NOT EXISTS(SELECT 1 FROM json_each(?2) token
      WHERE NOT EXISTS (SELECT 1 FROM json_each(token.value) synonym WHERE instr(lower(${content}),synonym.value)>0))`;
    return session.db.prepare(`WITH search_params(term,synonyms) AS (VALUES (?1,?2)),
      visible AS MATERIALIZED (${withPreferences(source,kind)}),
      normalized AS MATERIALIZED (SELECT visible.*, ${folded("coalesce(title,'')")} normalized_title FROM visible)
      SELECT normalized.* FROM normalized CROSS JOIN search_params WHERE ${filters} ORDER BY ${ranking},${title},normalized.scope,normalized.id LIMIT 9`)
      .bind(term,options,...(source.args ?? []),...preferenceArgs(session,kind));
  }));
  return kinds.map((kind,index) => ({kind,items:results[index].results.slice(0,8).map(row=>record(kind,row)),more:results[index].results.length>8}))
    .filter(group=>group.items.length);
}

export async function readRecovery(session: WorkspaceSession) {
  const available = await sources(session,recordKinds);
  const batch = await session.db.batch<Row>(recordKinds.flatMap(kind => {
    const source = available[kind];
    const base = withPreferences(source,kind);
    const args = [...(source.args ?? []),...preferenceArgs(session,kind)];
    return [
      session.db.prepare(`SELECT * FROM (${base}) WHERE favorite=1 ORDER BY title COLLATE NOCASE,scope,id LIMIT 8`).bind(...args),
      session.db.prepare(`SELECT * FROM (${base}) WHERE opened<>'' ORDER BY opened DESC,scope,id LIMIT 8`).bind(...args),
    ];
  }));
  const favorite = recordKinds.flatMap((kind,index)=>batch[2*index].results.map(row=>record(kind,row)));
  const recent = recordKinds.flatMap((kind,index)=>batch[2*index+1].results.map(row=>({item:record(kind,row),opened:row.opened ?? ""})));
  const tie = (a: WorkspaceRecord,b: WorkspaceRecord) => a.kind.localeCompare(b.kind) || a.scope.localeCompare(b.scope) || a.id.localeCompare(b.id);
  return {
    favorites:favorite.sort((a,b)=>a.title.localeCompare(b.title,"pt-BR") || tie(a,b)).slice(0,8),
    recent:recent.sort((a,b)=>b.opened.localeCompare(a.opened) || tie(a.item,b.item)).slice(0,8).map(({item})=>item),
  };
}

export async function resolveRecord(session: WorkspaceSession, target: RecordRef) {
  const source = (await sources(session,[target.kind]))[target.kind];
  const row = await session.db.prepare(`SELECT * FROM (${withPreferences(source,target.kind)}) WHERE id=? AND scope=?`)
    .bind(...(source.args ?? []),...preferenceArgs(session,target.kind),target.id,target.scope).first<Row>();
  return row ? record(target.kind,row) : null;
}

export async function saveRecordPreference(session: WorkspaceSession, target: RecordRef, change: { favorite: boolean } | { opened: string }) {
  const source = (await sources(session,[target.kind]))[target.kind];
  const sourceArgs = [...(source.args ?? []),target.id,target.scope];
  const visible = `FROM (${visibleSql(source)}) WHERE id=? AND scope=?`;
  const favorite = "favorite" in change;
  const statement = favorite && target.kind === "note"
    ? session.db.prepare(`INSERT INTO space_note_preferences(note,member,pinned,favorite)
      SELECT id,?,0,? ${visible} ON CONFLICT(note,member) DO UPDATE SET favorite=excluded.favorite`)
      .bind(session.id,Number(change.favorite),...sourceArgs)
    : session.db.prepare(`INSERT INTO workspace_bookmarks(member,kind,scope,target,${favorite ? "favorite" : "opened"})
      SELECT ?,?,scope,id,? ${visible} ON CONFLICT(member,kind,scope,target)
      DO UPDATE SET ${favorite ? "favorite=excluded.favorite" : "opened=max(workspace_bookmarks.opened,excluded.opened)"}`)
      .bind(session.id,target.kind,favorite ? Number(change.favorite) : change.opened,...sourceArgs);
  return (await statement.run()).meta.changes > 0;
}
