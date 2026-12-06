import { activeItem } from "../../lixeira/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { fingerprint, reply, secureUrl } from "../server";
import { readJsonRequest } from "../../../lib/http-body";
import { fold, type MaterialData, type Summary } from "./model";
import { errorReply, latestRows, LibraryError } from "./server";
import { knowledgeInput, knowledgeQuery, limits, museBrand, type MuseSettings } from "./knowledge-contract";
import { materialSearchText } from "./search-text.mjs";

const activeKey = "SELECT 1 FROM creative_muse_keys WHERE brand=? AND digest=?";

class InvalidKey extends Error {}

async function authenticate(request: Request) {
  const url = new URL(request.url);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    throw new LibraryError("Use HTTPS para acessar a API.", 403);
  const token = /^Bearer (eba_muse_[a-f0-9]{64})$/i.exec(request.headers.get("Authorization") || "")?.[1];
  if (!token) throw new InvalidKey();
  const db = env.DB;
  if (!db) throw new LibraryError("Biblioteca temporariamente indisponível.", 503);
  const digest = await fingerprint(token);
  if (!(await db.prepare(activeKey).bind(museBrand, digest).first())) throw new InvalidKey();
  return { db, digest };
}

function apiError(error: unknown) {
  if (error instanceof InvalidKey) {
    const response = reply({ error: "Chave de acesso ausente, inválida ou revogada." }, 401);
    response.headers.set("WWW-Authenticate", 'Bearer realm="EBA Creative Library"');
    return response;
  }
  if (error instanceof z.ZodError) {
    return reply({ error: "Confira os campos da solicitação.", issues: error.issues.map(({ path, code }) => ({
      field: path.join("."), code,
    })) }, 400);
  }
  return errorReply(error);
}

function sourceIdentity(value: string) {
  if (!secureUrl(value)) return "";
  const url = new URL(value);
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  for (const name of [...url.searchParams.keys()])
    if (/^(utm_.*|fbclid|gclid)$/i.test(name)) url.searchParams.delete(name);
  url.searchParams.sort();
  return url.href;
}

const titleIdentity = (title: string) => fold(title.trim().replace(/\s+/g, " "));
const duplicate = (id: string) => reply({ error: "Este material já está na Biblioteca.", id }, 409);

export async function importKnowledge(request: Request) {
  try {
    const { db, digest } = await authenticate(request);
    const input = knowledgeInput.parse(await readJsonRequest(request, limits.body));
    const { title, originalSource, quickSummary, relatedMaterials, tags, ...knowledge } = input;
    const source = sourceIdentity(originalSource);
    if (!source) throw new LibraryError("A fonte original deve ser uma URL HTTPS sem credenciais.");

    const normalizedTitle = titleIdentity(title);
    const id = "MUSE-" + await fingerprint(JSON.stringify([normalizedTitle, source]));
    // The first imported version retains the original identity even after edits.
    if (await db.prepare("SELECT 1 FROM creative_materials WHERE brand=? AND id=? AND version=1").bind(museBrand, id).first())
      return duplicate(id);

    const possibleMatches = await db.prepare(`SELECT id,title,json_extract(data,'$.url') source
      FROM creative_materials m WHERE brand=? AND ${latestRows} AND json_extract(data,'$.url')<>'' AND instr(search,?)>0`)
      .bind(museBrand, normalizedTitle.split(" ")[0]).all<{ id: string; title: string; source: string }>();
    const existing = possibleMatches.results.find((row) => titleIdentity(row.title) === normalizedTitle && sourceIdentity(row.source) === source);
    if (existing) return duplicate(existing.id);

    const related = [...new Set(relatedMaterials)];
    if (related.length) {
      const found = await db.prepare(`SELECT count(DISTINCT id) total FROM creative_materials
        WHERE brand=? AND id IN (SELECT value FROM json_each(?))`).bind(museBrand, JSON.stringify(related)).first<number>("total");
      if (found !== related.length) throw new LibraryError("Use IDs de materiais relacionados da Biblioteca da EBA Growth.");
    }
    const data: MaterialData = {
      note: quickSummary, url: originalSource, byline: "Muse AI", segments: [], related,
      knowledge: { ...knowledge, tags: [...new Map(tags.map((tag) => [fold(tag), tag])).values()], status: "pending_review" },
    };
    const summary: Summary = { id, version: 1, title, kind: "Estudo", profile: "EBA Web" };
    // The material, its review status and its history entry are one versioned write.
    const result = await db.prepare(`INSERT INTO creative_materials(brand,id,version,title,kind,profile,search,data,author,created)
      SELECT ?,?,1,?,?,?,?,?,'integration:muse',? WHERE EXISTS(${activeKey}) ON CONFLICT(brand,id,version) DO NOTHING`)
      .bind(museBrand, id, title, summary.kind, summary.profile, materialSearchText(summary, data), JSON.stringify(data),
        new Date().toISOString(), museBrand, digest).run();
    if (!result.meta.changes) {
      if (!(await db.prepare(activeKey).bind(museBrand, digest).first())) throw new InvalidKey();
      return duplicate(id);
    }
    return reply({ id, version: 1, status: "pending_review" }, 201);
  } catch (error) {
    return apiError(error);
  }
}

export async function searchKnowledge(request: Request) {
  try {
    const { db } = await authenticate(request);
    const params = new URL(request.url).searchParams;
    if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
      throw new LibraryError("Envie apenas um valor por parâmetro de busca.");
    const { q, category, id, page, limit } = knowledgeQuery.parse(Object.fromEntries(params));
    const categorySql = "coalesce(json_extract(data,'$.knowledge.category'),kind)";
    const rows = await db.prepare(`SELECT id,title,version,${categorySql} category,
      substr(coalesce(nullif(json_extract(data,'$.note'),''),json_extract(data,'$.segments[0].text'),''),1,1200) quickSummary,
      coalesce(json_extract(data,'$.knowledge.status'),'available') status
      FROM creative_materials m WHERE brand=? AND ${latestRows} AND ${activeItem("material", "m.id", "m.brand")} AND instr(search,?)>0
      ${id ? "AND id=?" : ""} ${category ? `AND ${categorySql}=? COLLATE NOCASE` : ""}
      ORDER BY created DESC,id LIMIT ? OFFSET ?`)
      .bind(museBrand, fold(q), ...(id ? [id] : []), ...(category ? [category] : []), limit + 1, (page - 1) * limit).all();
    return reply({ items: rows.results.slice(0, limit), page, next: rows.results.length > limit });
  } catch (error) {
    return apiError(error);
  }
}

export async function getMuseSettings(db: D1Database, page: number): Promise<MuseSettings> {
  const pageSize = 20;
  const [key, imports] = await Promise.all([
    db.prepare("SELECT id,created FROM creative_muse_keys WHERE brand=?").bind(museBrand).first<NonNullable<MuseSettings["key"]>>(),
    db.prepare(`SELECT m.id,m.title,initial.created imported,json_extract(m.data,'$.knowledge.status') status
      FROM creative_materials initial JOIN creative_materials m ON m.brand=initial.brand AND m.id=initial.id
      WHERE initial.brand=? AND initial.version=1 AND initial.author='integration:muse' AND ${latestRows}
      ORDER BY initial.created DESC,m.id LIMIT ? OFFSET ?`)
      .bind(museBrand, pageSize + 1, (page - 1) * pageSize).all<MuseSettings["imports"][number]>(),
  ]);
  return { key, imports: imports.results.slice(0, pageSize), next: imports.results.length > pageSize };
}

export async function createMuseKey(db: D1Database, author: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = "eba_muse_" + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const changes = await db.prepare(`INSERT INTO creative_muse_keys(brand,id,digest,created,author) VALUES (?,?,?,?,?)
    ON CONFLICT(brand) DO NOTHING`).bind(museBrand, crypto.randomUUID(), await fingerprint(token), new Date().toISOString(), author).run();
  if (!changes.meta.changes) throw new LibraryError("Revogue a chave ativa antes de gerar outra.", 409);
  return token;
}

export async function revokeMuseKey(db: D1Database, id: string) {
  const result = await db.prepare("DELETE FROM creative_muse_keys WHERE brand=? AND id=?").bind(museBrand, id).run();
  if (!result.meta.changes) throw new LibraryError("A chave ativa mudou. Atualize a página e confira o acesso.", 409);
}
