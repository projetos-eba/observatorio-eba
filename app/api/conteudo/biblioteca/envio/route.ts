import { validateMedia } from "../../../../conteudo/biblioteca/validate-media";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { readJsonRequest } from "../../../../../lib/http-body";
import {
  access,
  errorReply,
  LibraryError,
} from "../../../../conteudo/biblioteca/server";
import { partSize, mediaMax } from "../../../../conteudo/biblioteca/model";
import { reply } from "../../../../conteudo/server";
export const dynamic = "force-dynamic";
type Upload = {
  id: string;
  objectKey: string;
  uploadId: string;
  name: string;
  mime: string;
  size: number;
  ready: number;
};
const fields = z.object({
  id: z.string().uuid(),
  action: z.enum(["start", "complete"]),
  mime: z.enum(["video/mp4", "video/quicktime", "application/pdf"]).optional(),
  name: z.string().trim().min(1).max(240).optional(),
  size: z.number().int().positive().optional(),
});
async function uploadFor(
  db: D1Database,
  brand: string,
  member: string,
  id: string,
) {
  return db
    .prepare(
      "SELECT * FROM creative_uploads WHERE id=? AND brand=? AND member=?",
    )
    .bind(id, brand, member)
    .first<Upload>();
}
function bucket() {
  if (!env.BUCKET) throw new LibraryError("Armazenamento indisponível.", 503);
  return env.BUCKET;
}
export async function POST(req: Request) {
  try {
    const { db, brand, session } = await access(req),
      b = bucket(),
      p = fields.parse(await readJsonRequest(req));
    let row = await uploadFor(db, brand, session.id, p.id);
    if (p.action === "start") {
      if (!p.size || !p.name || !p.mime || p.size > mediaMax(p.mime))
        throw new LibraryError("Tipo ou tamanho de arquivo inválido.", 413);
      if (!row) {
        const key = "biblioteca/" + encodeURIComponent(brand) + "/" + p.id;
        const u = await b.createMultipartUpload(key, {
          httpMetadata: { contentType: p.mime },
        });
        try {
          const r = await db
            .prepare(
              "INSERT OR IGNORE INTO creative_uploads(id,brand,member,objectKey,uploadId,name,mime,size,created) VALUES(?,?,?,?,?,?,?,?,?)",
            )
            .bind(
              p.id,
              brand,
              session.id,
              key,
              u.uploadId,
              p.name,
              p.mime,
              p.size,
              new Date().toISOString(),
            )
            .run();
          if (!r.meta.changes) await u.abort();
        } catch (e) {
          await u.abort().catch(() => {});
          throw e;
        }
        row = await uploadFor(db, brand, session.id, p.id);
      }
      if (
        !row ||
        row.name !== p.name ||
        row.size !== p.size ||
        row.mime !== p.mime
      )
        throw new LibraryError("Este envio pertence a outro arquivo.", 409);
      const parts = await db
        .prepare("SELECT part FROM creative_parts WHERE upload=?")
        .bind(p.id)
        .all<{ part: number }>();
      return reply({
        ready: !!row.ready,
        parts: parts.results.map((x) => x.part),
      });
    }
    if (!row) throw new LibraryError("Envio indisponível.", 404);
    if (!row.ready) {
      const parts = await db
        .prepare(
          "SELECT part partNumber,etag FROM creative_parts WHERE upload=? ORDER BY part",
        )
        .bind(row.id)
        .all<R2UploadedPart>();
      if (parts.results.length !== Math.ceil(row.size / partSize))
        throw new LibraryError("Ainda faltam partes do arquivo.", 409);
      const old = await b.head(row.objectKey);
      const assembled =
        old ||
        (await b
          .resumeMultipartUpload(row.objectKey, row.uploadId)
          .complete(parts.results));
      if (assembled.size !== row.size)
        throw new LibraryError("Tamanho do arquivo divergente.");
      await validateMedia(b, row.objectKey, row.mime, row.size);
      await db
        .prepare("UPDATE creative_uploads SET ready=1 WHERE id=?")
        .bind(row.id)
        .run();
    }
    return reply({ ready: true });
  } catch (e) {
    return errorReply(e);
  }
}
export async function PUT(req: Request) {
  try {
    const { db, brand, session, query } = await access(req);
    const row = await uploadFor(db, brand, session.id, query.get("id") || "");
    if (!row || row.ready) throw new LibraryError("Envio indisponível.", 409);
    const part = Number(query.get("parte")),
      count = Math.ceil(row.size / partSize);
    if (!Number.isInteger(part) || part < 1 || part > count)
      throw new LibraryError("Parte inválida.");
    const expected = part < count ? partSize : row.size - (part - 1) * partSize;
    if (Number(req.headers.get("content-length")) !== expected || !req.body)
      throw new LibraryError("Tamanho divergente.", 413);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length !== expected) throw new LibraryError("Parte incompleta.");
    if (part === 1) {
      const head = new TextDecoder().decode(bytes.subarray(0, 12));
      if (
        row.mime === "application/pdf"
          ? !head.startsWith("%PDF-")
          : !(
              row.mime === "video/quicktime"
                ? ["ftyp", "moov", "mdat", "wide", "free", "skip"]
                : ["ftyp"]
            ).includes(head.slice(4, 8))
      )
        throw new LibraryError("Assinatura do arquivo incompatível.", 415);
    }
    const saved = await bucket()
      .resumeMultipartUpload(row.objectKey, row.uploadId)
      .uploadPart(part, bytes);
    await db
      .prepare(
        "INSERT INTO creative_parts(upload,part,etag) VALUES(?,?,?) ON CONFLICT(upload,part) DO UPDATE SET etag=excluded.etag",
      )
      .bind(row.id, part, saved.etag)
      .run();
    return reply({ part });
  } catch (e) {
    return errorReply(e);
  }
}
