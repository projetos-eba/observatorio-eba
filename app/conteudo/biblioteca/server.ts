import { z } from "zod";
import { getCrmMember, canAccessBrand } from "../../crm/session";
import { brandsFor, fail, sameOrigin, secureUrl } from "../server";
import { RequestBodyError } from "../../../lib/http-body";
import type { Material, MaterialData, Summary } from "./model";
import { archiveConflictMessage, isArchiveConflict, isBrandArchived, itemArchived } from "../../lixeira/server";
import { materialSearchText } from "./search-text.mjs";

export { idSchema, refSchema } from "./reference";
export const segmentSchema = z.object({
  text: z.string().trim().min(1).max(8000),
  second: z.number().min(0).max(86400).optional(),
  page: z.number().int().min(1).max(200).optional(),
  anchor: z.string().max(180).optional(),
});
export const urlSchema = z
  .string()
  .max(3000)
  .refine((v) => !v || secureUrl(v));
export class LibraryError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
export function errorReply(e: unknown) {
  if (isArchiveConflict(e)) return fail(archiveConflictMessage, 409);
  if (e instanceof LibraryError || e instanceof RequestBodyError)
    return fail(e.message, e.status);
  if (e instanceof z.ZodError) return fail("Confira os dados do formulário.");
  return fail("Biblioteca temporariamente indisponível.", 503);
}
export async function access(req: Request, admin = false) {
  if (req.method !== "GET" && req.method !== "HEAD" && !sameOrigin(req))
    throw new LibraryError("Origem inválida.", 403);
  const session = await getCrmMember();
  if (!session) throw new LibraryError("Entre para acessar a Biblioteca.", 401);
  if (admin && !session.admin)
    throw new LibraryError("Acesso administrativo necessário.", 403);
  const query = new URL(req.url).searchParams;
  const brand = query.get("marca") || "eba";
  if (
    !(await canAccessBrand(session, brand)) ||
    !(await brandsFor(session)).some((b) => b.id === brand && b.active)
  )
    throw new LibraryError("Marca indisponível.", 404);
  if (req.method !== "GET" && req.method !== "HEAD" && await isBrandArchived(session.db, brand))
    throw new LibraryError(archiveConflictMessage, 409);
  return { session, db: session.db, brand, query };
}
export const latestRows =
  "NOT EXISTS(SELECT 1 FROM creative_materials n WHERE n.brand=m.brand AND n.id=m.id AND n.version>m.version)";
export const reviewStatusColumn = "json_extract(data,'$.knowledge.status')";
export async function material(
  db: D1Database,
  brand: string,
  id: string,
  version?: number,
) {
  const row = await db
    .prepare(
      "SELECT id,version,title,kind,profile,data FROM creative_materials WHERE brand=? AND id=? " +
        (version ? "AND version=? " : "") +
        "ORDER BY version DESC LIMIT 1",
    )
    .bind(brand, id, ...(version ? [version] : []))
    .first<Summary & { data: string }>();
  if (!row) throw new LibraryError("Material indisponível.", 404);
  const { data, ...summary } = row;
  return { ...summary, ...JSON.parse(data) } as Material;
}
export async function activeMaterial(db: D1Database, brand: string, id: string, version?: number) {
  if (await itemArchived(db, { kind: "material", scope: brand, target: id }))
    throw new LibraryError(archiveConflictMessage, 409);
  return material(db, brand, id, version);
}

export function requireReviewed(item: Material) {
  if (item.knowledge?.status === "pending_review")
    throw new LibraryError("Aprove o material importado antes de usá-lo.", 409);
  return item;
}
export async function saveMaterial(
  db: D1Database,
  brand: string,
  author: string,
  s: Summary,
  data: MaterialData,
  expected: number,
  claim?: { id: string; updated: string } | { draft: { revision: number } },
) {
  const searchable = materialSearchText(s, data);
  const serialized = JSON.stringify(data);
  const encoder = new TextEncoder();
  if (
    encoder.encode(serialized).byteLength +
      encoder.encode(searchable).byteLength >
    1_900_000
  )
    throw new LibraryError(
      "O texto deste material atingiu o limite. Salve os novos trechos em outro material relacionado.",
      413,
    );
  const claimSql = !claim ? "" : "draft" in claim
    ? " AND EXISTS(SELECT 1 FROM library_drafts WHERE member=? AND brand=? AND id=? AND revision=? AND published=0)"
    : " AND EXISTS(SELECT 1 FROM creative_jobs WHERE id=? AND updated=? AND state='preparing')";
  const claimArgs = !claim ? [] : "draft" in claim
    ? [author,brand,s.id,claim.draft.revision] : [claim.id,claim.updated];
  const result = await db
    .prepare(
      "INSERT OR IGNORE INTO creative_materials(brand,id,version,title,kind,profile,search,data,author,created) SELECT ?,?,?,?,?,?,?,?,?,? WHERE COALESCE((SELECT MAX(version) FROM creative_materials WHERE brand=? AND id=?),0)=?" + claimSql,
    )
    .bind(
      brand,
      s.id,
      expected + 1,
      s.title,
      s.kind,
      s.profile,
      searchable,
      serialized,
      author,
      new Date().toISOString(),
      brand,
      s.id,
      expected,
      ...claimArgs,
    )
    .run();
  if (!result.meta.changes) {
    const saved = await material(db, brand, s.id, expected + 1).catch(() => null);
    if (
      !saved || saved.title !== s.title ||
      saved.kind !== s.kind ||
      saved.profile !== s.profile ||
      Object.entries(data).some(
        ([k, v]) =>
          JSON.stringify(saved[k as keyof Material]) !== JSON.stringify(v),
      )
    )
      throw new LibraryError(
        "Este material mudou. Reabra a versão atual.",
        409,
      );
  }
  return { id: s.id, version: expected + 1 };
}
