import { activeItem, trashEnabled } from "../../lixeira/server";
import { z } from "zod";
import { type WorkspaceSession } from "../../crm/session";
import { noteDocument, noteTitle, fold, uniqueTags, uuid, type Note, type NoteDocument } from "../../meu-espaco/model";
import {
  companiesFor, conflict, documentFiles, filesFor, missing, noteAccess, noteCard, noteSearchText, noteSelect,
  parseId, readSpaceJson, reply, requireCompany, requireFiles, SpaceError, spaceRequest, visibleNote,
} from "../../meu-espaco/server";

export const dynamic = "force-dynamic";
const commands = z.discriminatedUnion("action", [
  z.object({ action:z.literal("save"), id:uuid, revision:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1), document:noteDocument }),
  z.object({ action:z.literal("share"), id:uuid, readers:z.array(z.string().min(1).max(240)).max(30) }),
  z.object({ action:z.literal("preference"), id:uuid, pinned:z.boolean().optional(), favorite:z.boolean().optional() }),
]);

export async function GET(request: Request) {
  return spaceRequest(request, async (session, query) => {
    const { db, id } = session;
    if (query.has("id")) return reply(await detail(session, parseId(query)));
    if (query.has("membros")) {
      const note = await visibleNote(session, uuid.parse(query.get("membros")));
      if (note.owner !== id) throw missing();
      return reply({ members: (await db.prepare("SELECT id,name FROM crm_members WHERE id<>? ORDER BY name,id").bind(id).all()).results });
    }
    const page = z.coerce.number().int().min(1).max(1000).parse(query.get("pagina") || 1);
    const term = fold((query.get("q") || "").trim().slice(0, 120));
    const tag = (query.get("tag") || "").slice(0, 32);
    const base = noteSelect() + ` WHERE ${noteAccess("n")} AND instr(v.search,?)>0
      AND (?='' OR ? IN(SELECT value FROM json_each(v.document,'$.tags')))
      AND (?=0 OR p.favorite=1)`;
    const values = [id, id, id, term, tag, tag, Number(query.get("favoritas")==="1")];
    const [rows, tags, companies] = await Promise.all([
      db.prepare(base + " ORDER BY coalesce(p.pinned,0) DESC,n.updated DESC,n.id DESC LIMIT 25 OFFSET ?")
        .bind(...values, (page-1)*24).all<Parameters<typeof noteCard>[0]>(),
      db.prepare(`SELECT DISTINCT tags.value tag FROM space_notes n JOIN space_note_versions v ON v.note=n.id AND v.revision=n.revision
        JOIN json_each(v.document,'$.tags') tags WHERE ${noteAccess("n")} ORDER BY tag LIMIT 60`)
        .bind(id,id).all<{ tag: string }>(),
      companiesFor(session),
    ]);
    return reply({ me:id, canTrash:trashEnabled(), items:rows.results.slice(0,24).map(row => noteCard(row,id)), next:rows.results.length>24,
      tags:tags.results.map(row=>row.tag), companies });
  });
}

function linkedNotes(document: NoteDocument) {
  return [...new Set(document.sections.flatMap(section =>
    section.blocks.flatMap(block => block.type === "link" ? [block.target] : [])))];
}

async function detail(session: WorkspaceSession, id: string): Promise<Note> {
  const row = await visibleNote(session, id);
  const card = noteCard(row, session.id);
  const document = JSON.parse(row.document) as NoteDocument;
  const targets = linkedNotes(document);
  const [attachments, companies, readers, allowed] = await Promise.all([
    filesFor(session.db, documentFiles(document)),
    companiesFor(session),
    card.canEdit ? session.db.prepare("SELECT member FROM space_note_readers WHERE note=? ORDER BY member").bind(id).all<{member: string}>() : null,
    targets.length ? session.db.prepare(`SELECT n.id, json_extract(v.document,'$.title') title FROM space_notes n
      JOIN space_note_versions v ON v.note=n.id AND v.revision=n.revision
      WHERE n.id IN (SELECT value FROM json_each(?)) AND ${noteAccess("n")}`).bind(JSON.stringify(targets),session.id,session.id).all<{id:string;title:string}>() : null,
  ]);
  const links = Object.fromEntries((allowed?.results ?? []).map(v => [v.id,noteTitle(v.title)]));
  if (!card.canEdit) {
    document.sections = document.sections.map(s => ({ ...s, blocks: s.blocks.filter(b => b.type !== "link" || Object.hasOwn(links,b.target)) }));
  }
  if (!companies.some(c => c.id === document.company)) document.company = null;
  const source = card.canEdit && row.capture && await session.db.prepare(`SELECT id FROM space_captures c
    WHERE id=? AND owner=? AND ${activeItem("capture","c.id","c.owner")}`).bind(row.capture,session.id).first<string>("id");
  return { ...card, document, attachments, links, revision:row.revision, capture:source || null,
    readers:readers?.results.map(r=>r.member) ?? [] };
}

export async function POST(request: Request) {
  return spaceRequest(request, async (session) => {
    const command = commands.parse(await readSpaceJson(request));
    const { db, id: viewer } = session;
    const { id } = command;
    if (command.action === "preference") {
      await visibleNote(session,id);
      await db.prepare(`INSERT INTO space_note_preferences(note,member,pinned,favorite) VALUES(?,?,coalesce(?,0),coalesce(?,0))
        ON CONFLICT(note,member) DO UPDATE SET pinned=coalesce(?,space_note_preferences.pinned),favorite=coalesce(?,space_note_preferences.favorite)`)
        .bind(id,viewer,...[command.pinned,command.favorite,command.pinned,command.favorite].map(value=>value===undefined?null:Number(value))).run();
      return reply({ok:true});
    }
    if (command.action === "share") {
      if ((await visibleNote(session,id)).owner !== viewer) throw missing();
      const selected = [...new Set(command.readers)].filter(member=>member!==viewer);
      const members = await db.prepare("SELECT count(*) n FROM crm_members WHERE id IN (SELECT value FROM json_each(?))")
        .bind(JSON.stringify(selected)).first<number>("n");
      if (members !== selected.length) throw new SpaceError("Escolha pessoas disponíveis na equipe.", 400);
      await db.batch([
        db.prepare("DELETE FROM space_note_readers WHERE note=?").bind(id),
        db.prepare("INSERT INTO space_note_readers(note,member) SELECT ?,value FROM json_each(?)").bind(id,JSON.stringify(selected)),
      ]);
      return reply(await detail(session,id));
    }
    const {revision} = command;
    const document = {...command.document,tags:uniqueTags(command.document.tags)};
    const before = revision > 0 ? await visibleNote(session,id) : null;
    if (before && before.owner !== viewer) throw missing();
    const previousLinks = new Set(before ? linkedNotes(JSON.parse(before.document) as NoteDocument) : []);
    const targets = linkedNotes(document).filter(target => !previousLinks.has(target));
    const [visibleLinks] = await Promise.all([
      targets.length ? db.prepare(`SELECT count(*) n FROM space_notes n
        WHERE n.id IN (SELECT value FROM json_each(?)) AND ${noteAccess("n")}`)
        .bind(JSON.stringify(targets),viewer,viewer).first<number>("n") : 0,
      requireCompany(session,document.company),
      requireFiles(session,documentFiles(document)),
    ]);
    if (visibleLinks !== targets.length) throw missing();
    const serialized = JSON.stringify(document);
    const next = revision + 1;
    const now = new Date().toISOString();
    const first = revision === 0 ? [db.prepare(`INSERT INTO space_notes(id,owner,created,updated,revision) VALUES(?,?,?,?,0)
      ON CONFLICT(id) DO NOTHING`).bind(id,viewer,now,now)] : [];
    await db.batch([
      ...first,
      db.prepare(`INSERT INTO space_note_versions(note,revision,document,search,author,at)
        SELECT id,?,?,?,?,? FROM space_notes WHERE id=? AND owner=? AND revision=? ON CONFLICT(note,revision) DO NOTHING`)
        .bind(next,serialized,noteSearchText(document),viewer,now,id,viewer,revision),
      db.prepare(`UPDATE space_notes SET revision=?,updated=? WHERE id=? AND owner=? AND revision=?
        AND EXISTS(SELECT 1 FROM space_note_versions WHERE note=? AND revision=? AND document=?)`)
        .bind(next,now,id,viewer,revision,id,next,serialized),
    ]);
    const row = await visibleNote(session,id);
    if (row.owner !== viewer) throw missing();
    if (row.revision !== next || row.document !== serialized) throw conflict();
    return reply(await detail(session,id),revision === 0 ? 201 : 200);
  });
}
