import { z } from "zod";
import { readJsonRequest, RequestBodyError } from "../../lib/http-body";
import { accountScope, getCrmMember, type WorkspaceSession } from "../crm/session";
import { brandsFor, fail, reply, sameOrigin } from "../conteudo/server";
import { activeClient, activeItem, isArchiveConflict, trashEnabled } from "../lixeira/server";
import {
  fold, noteTitle, uuid, uniqueTags, type Attachment, type NoteCard, type NoteDocument,
  type SpaceOptions,
} from "./model";

export class SpaceError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export const missing = () => new SpaceError("Registro indisponível.", 404);
export const conflict = () => new SpaceError("Este registro mudou em outra sessão. Confira a versão atual.", 409);

export async function spaceRequest(request: Request, handle: (session: WorkspaceSession, query: URLSearchParams) => Promise<Response>) {
  try {
    if (!["GET", "HEAD"].includes(request.method) && !sameOrigin(request)) return fail("Origem inválida.", 403);
    const session = await getCrmMember();
    return session ? await handle(session, new URL(request.url).searchParams) : fail("Entre para abrir Meu espaço.", 401);
  } catch (error) {
    if (error instanceof SpaceError || error instanceof RequestBodyError) return fail(error.message, error.status);
    if (isArchiveConflict(error)) return fail("O registro ou arquivo está na Lixeira ou foi excluído.",409);
    if (error instanceof z.ZodError) return fail("Confira os campos e tente novamente.", 400);
    return fail("Meu espaço está indisponível. Tente novamente.", 503);
  }
}
export const readSpaceJson = (request: Request) => readJsonRequest(request, 240_000);
export { fail, reply };
export const parseId = (query: URLSearchParams) => uuid.parse(query.get("id"));

export async function companiesFor(session: WorkspaceSession) {
  const scope = accountScope(session, "a.company");
  return (await session.db.prepare(`SELECT a.company id, c.name FROM crm_accounts a
    JOIN crm_companies c ON c.id=a.company WHERE ${scope.sql} AND ${activeClient("a.company")} ORDER BY c.name,a.company`)
    .bind(...scope.args).all<{ id: string; name: string }>()).results;
}
export async function requireCompany(session: WorkspaceSession, id: string | null) {
  if (id && !(await companiesFor(session)).some(company => company.id === id)) throw missing();
}
export function noteAccess(note: string) {
  return `(${activeItem("note",note+".id",note+".owner")}) AND (${note}.owner=? OR EXISTS(SELECT 1 FROM space_note_readers r WHERE r.note=${note}.id AND r.member=?))`;
}

type NoteRow = {
  id: string; owner: string; capture: string | null; updated: string; revision: number;
  document: string; pinned: number | null; favorite: number | null; shared: number;
};
export function noteSelect() {
  return `SELECT n.*, v.document, p.pinned, p.favorite,
    EXISTS(SELECT 1 FROM space_note_readers sr WHERE sr.note=n.id) shared
    FROM space_notes n JOIN space_note_versions v ON v.note=n.id AND v.revision=n.revision
    LEFT JOIN space_note_preferences p ON p.note=n.id AND p.member=?`;
}
export function noteCard(row: NoteRow, viewer: string): NoteCard {
  const doc = JSON.parse(row.document) as NoteDocument;
  const blocks = doc.sections.flatMap(section => section.blocks);
  const excerpt = doc.summary.trim() || blocks.flatMap(b => "text" in b ? [b.text] : "items" in b ? b.items.map(i => i.text) : []).find(Boolean) || "";
  return {id: row.id, title: noteTitle(doc.title), updated: row.updated, tags: doc.tags, excerpt: excerpt.slice(0, 240),
    shared: !!row.shared, canEdit: row.owner === viewer, pinned: !!row.pinned, favorite: !!row.favorite};
}
export async function visibleNote(session: WorkspaceSession, id: string) {
  const row = await session.db.prepare(noteSelect() + ` WHERE n.id=? AND ${noteAccess("n")}`)
    .bind(session.id, id, session.id, session.id).first<NoteRow>();
  if (!row) throw missing();
  return row;
}
export function noteSearchText(document: NoteDocument) {
  return fold([document.title, document.summary, ...document.tags, ...document.sections.flatMap(s =>
    [s.title, ...s.blocks.flatMap(b => "text" in b ? [b.text] : "items" in b ? b.items.map(i => i.text) : b.type==="link" || b.type==="placeholder" ? [] : "label" in b ? [b.label] : [b.alt])])].join(" "));
}

export async function filesFor(db: D1Database, ids: string[]) {
  if (!ids.length) return [];
  const { results } = await db.prepare("SELECT id,name,mime,size FROM space_attachments WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(ids)).all<Attachment>();
  return ids.flatMap(id => results.filter(row => row.id === id));
}
export async function requireFiles(session: WorkspaceSession, ids: string[]) {
  if (!ids.length) return;
  const n = await session.db.prepare("SELECT count(*) n FROM space_attachments WHERE owner=? AND id IN (SELECT value FROM json_each(?))")
    .bind(session.id, JSON.stringify([...new Set(ids)])).first<number>("n");
  if (n !== new Set(ids).size) throw missing();
}

export async function spaceOptions(session: WorkspaceSession): Promise<SpaceOptions> {
  const {db, id} = session;
  const [companies, brands, recent, allTags] = await Promise.all([
    companiesFor(session),
    brandsFor(session),
    db.prepare(`SELECT id,title,kind,created FROM space_captures c WHERE owner=? AND ${activeItem("capture","c.id","c.owner")} AND archived_at IS NULL ORDER BY created DESC,id DESC LIMIT 3`)
      .bind(id).all<SpaceOptions["recent"][number]>(),
    db.prepare(`SELECT tags FROM (SELECT tags,created at FROM space_captures c WHERE owner=? AND ${activeItem("capture","c.id","c.owner")}
      UNION ALL SELECT json_extract(v.document,'$.tags'),n.updated FROM space_notes n JOIN space_note_versions v
        ON v.note=n.id AND v.revision=n.revision WHERE n.owner=? AND ${activeItem("note","n.id","n.owner")}) ORDER BY at DESC LIMIT 50`)
      .bind(id, id).all<{tags: string}>(),
  ]);
  return {
    me: id, canTrash:trashEnabled(), companies, brands: brands.filter(b => b.active && !b.archivedAt).map(b => ({id:b.id,name:b.name})),
    recent: recent.results.map(row => ({...row,kind:row.kind || null})),
    tags: uniqueTags(allTags.results.flatMap(r => JSON.parse(r.tags) as string[])).slice(0,6),
  };
}

export function documentFiles(document: NoteDocument) {
  return [...new Set([...document.attachmentIds, ...document.sections.flatMap(s => s.blocks.flatMap(b => b.type === "image" ? [b.attachment] : []))])];
}
