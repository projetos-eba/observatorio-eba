import { env } from "cloudflare:workers";
import { personalTrash, type TrashTarget } from "./model";

const requested = "WITH requested AS (SELECT ? scope, ? target)";
const uses = `SELECT 1 FROM requested t JOIN hub_entries e ON e.brand=t.scope AND e.kind='edition'
  JOIN json_each(e.data,'$.library') r ON json_extract(r.value,'$.id')=t.target
  UNION ALL SELECT 1 FROM requested t JOIN creative_materials m ON m.brand=t.scope AND m.id<>t.target
  JOIN json_each(m.data,'$.related') r ON r.value=t.target
  WHERE NOT EXISTS(SELECT 1 FROM creative_materials newer WHERE newer.brand=m.brand AND newer.id=m.id AND newer.version>m.version)`;

export const materialUnused = `NOT EXISTS(${uses})`;
export const personalFileKey = (id: string) => "meu-espaco/arquivo/" + id;

export function fileRetired(db: D1Database, key: string) {
  return db.prepare("SELECT 1 FROM workspace_purge_files WHERE key=?").bind(key).first();
}

function candidates(item: TrashTarget) {
  if (personalTrash(item.kind)) return {
    sql: `SELECT DISTINCT 'meu-espaco/arquivo/'||a.id key,a.size FROM space_file_refs f
      JOIN space_attachments a ON a.id=f.id AND a.owner=?
      WHERE f.kind=? AND f.target=? AND NOT EXISTS(SELECT 1 FROM space_file_refs other
        WHERE other.id=f.id AND (other.kind<>f.kind OR other.target<>f.target))`,
    args: [item.scope, item.kind, item.target],
  };
  return {
    sql: `SELECT f.key,max(f.size) size FROM library_file_refs f JOIN (SELECT ? prefix) storage
      WHERE f.brand=? AND f.id=? AND substr(f.key,1,length(storage.prefix))=storage.prefix
      AND (instr(substr(f.key,length(storage.prefix)+1),'/')=0 OR f.key GLOB storage.prefix||'import/*')
      AND NOT EXISTS(SELECT 1 FROM library_file_refs other WHERE other.key=f.key AND (other.brand<>f.brand OR other.id<>f.id))
      GROUP BY f.key`,
    args: ["biblioteca/" + encodeURIComponent(item.scope) + "/", item.scope, item.target],
  };
}

export async function purgePreview(db: D1Database, item: TrashTarget) {
  const { sql,args } = candidates(item);
  const [files,blocked,transcripts] = await Promise.all([
    db.prepare(`SELECT count(*) files,coalesce(sum(size),0) bytes FROM (${sql})`).bind(...args).first<{files:number;bytes:number}>(),
    item.kind === "material" ? db.prepare(`${requested} SELECT 1 FROM (${uses}) LIMIT 1`).bind(item.scope,item.target).first() : null,
    transcriptFiles(item),
  ]);
  return { files:(files?.files ?? 0)+transcripts.objects.length, bytes:(files?.bytes ?? 0)+transcripts.objects.reduce((sum,file)=>sum+file.size,0), blocked: blocked ? "Este material está vinculado a uma peça editorial ou a outro material. Resolva o vínculo antes de excluir." : undefined };
}

export function purgeRecords(db: D1Database, item: TrashTarget, command: string, title: string) {
  const guard = "EXISTS(SELECT 1 FROM workspace_purges WHERE command=?)";
  const { kind,scope,target } = item;
  const { sql,args } = candidates(item);
  const statements = [
    db.prepare(`INSERT INTO workspace_purges(command,kind,scope,target,title)
      SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM workspace_lifecycle_events WHERE command=? AND action='purge')`)
      .bind(command,kind,scope,target,title,command),
    db.prepare(`INSERT INTO workspace_purge_files(key,command,size)
      SELECT key,?,size FROM (${sql}) WHERE ${guard}`).bind(command,...args,command),
  ];
  const files = "SELECT key FROM workspace_purge_files WHERE command=?";
  if (kind === "capture") statements.push(
    db.prepare(`UPDATE space_notes SET capture=NULL WHERE capture=? AND owner=? AND ${guard}`).bind(target,scope,command),
    db.prepare(`DELETE FROM space_conversions WHERE capture=? AND ${guard}`).bind(target,command),
    db.prepare(`DELETE FROM space_captures WHERE id=? AND owner=? AND ${guard}`).bind(target,scope,command),
  );
  if (kind === "note") statements.push(
    ...["space_note_readers","space_note_preferences","space_note_versions"].map(table=>
      db.prepare(`DELETE FROM ${table} WHERE note=? AND ${guard}`).bind(target,command)),
    db.prepare(`DELETE FROM space_notes WHERE id=? AND owner=? AND ${guard}`).bind(target,scope,command),
  );
  if (personalTrash(kind)) statements.push(db.prepare(`DELETE FROM space_attachments WHERE 'meu-espaco/arquivo/'||id IN (${files})`).bind(command));
  else statements.push(
    db.prepare(`UPDATE creative_jobs SET input='{}',output='' WHERE brand=?
      AND EXISTS(SELECT 1 FROM json_each(input,'$.refs') r WHERE json_extract(r.value,'$.id')=?2
        UNION ALL SELECT 1 FROM json_each(input,'$.neighbors') r WHERE json_extract(r.value,'$.id')=?2)
      AND ${guard}`).bind(scope,target,command),
    db.prepare(`DELETE FROM library_drafts WHERE brand=? AND id=? AND ${guard}`).bind(scope,target,command),
    db.prepare(`DELETE FROM library_reading WHERE brand=? AND id=? AND ${guard}`).bind(scope,target,command),
    db.prepare(`DELETE FROM library_collection_entries WHERE target=? AND collection IN
      (SELECT id FROM library_collections WHERE brand=?) AND ${guard}`).bind(target,scope,command),
    db.prepare(`DELETE FROM creative_materials WHERE brand=? AND id=? AND ${guard}`).bind(scope,target,command),
    db.prepare(`DELETE FROM creative_uploads WHERE objectKey IN (${files})`).bind(command),
  );
  return statements;
}

async function transcriptFiles(item: TrashTarget) {
  if (item.kind !== "material" || !env.BUCKET) return {objects:[], truncated:false};
  const prefix = "biblioteca/transcricoes/" + encodeURIComponent(item.scope) + "/" + item.target + "/";
  const listing = await env.BUCKET.list({prefix,limit:200});
  return {objects:listing.objects.filter(object => /^\d+-[\d.]+-[\d.]+\.json$/.test(object.key.slice(prefix.length))),
    truncated:listing.truncated};
}

export async function finishPurge(db: D1Database, item: TrashTarget) {
  const purge = await db.prepare("SELECT command,finished FROM workspace_purges WHERE kind=? AND scope=? AND target=?")
    .bind(item.kind,item.scope,item.target).first<{command:string;finished:number}>();
  if (!purge) return null;
  if (!purge.finished && !env.BUCKET && item.kind === "material") return {pending:true};
  let truncated = false;
  if (!purge.finished && item.kind === "material") {
    try {
      const transcripts = await transcriptFiles(item);
      truncated = transcripts.truncated;
      if (transcripts.objects.length) {
        await db.batch(transcripts.objects.map(file=>db.prepare(
          "INSERT INTO workspace_purge_files(key,command,size) VALUES(?,?,?) ON CONFLICT(key) DO NOTHING"
        ).bind(file.key,purge.command,file.size)));
      }
    } catch {
      return {pending:true};
    }
  }
  const {results} = await db.prepare("SELECT key,size FROM workspace_purge_files WHERE command=?").bind(purge.command)
    .all<{key:string;size:number}>();
  if (!purge.finished) {
    try {
      if (results.length) {
        if (!env.BUCKET) return {pending:true};
        for (let index=0; index<results.length; index+=500) {
          await env.BUCKET.delete(results.slice(index,index+500).map(file=>file.key));
        }
      }
      if (truncated) return {pending:true};
      await db.prepare("UPDATE workspace_purges SET finished=1,title='' WHERE command=?").bind(purge.command).run();
    } catch {
      return {pending:true};
    }
  }
  return {pending:false, files:results.length, bytes:results.reduce((sum,file)=>sum+file.size,0)};
}
