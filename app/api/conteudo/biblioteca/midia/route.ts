import { env } from "cloudflare:workers";
import {
  access,
  errorReply,
  LibraryError,
  material,
} from "../../../../conteudo/biblioteca/server";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const { db, brand, query } = await access(req);
    const item = await material(
      db,
      brand,
      query.get("id") || "",
      Number(query.get("versao")) || undefined,
    );
    const file = query.has("capa") ? item.cover : item.media;
    const bucket = env.BUCKET;
    if (!file || !bucket) throw new LibraryError("Arquivo indisponível.", 404);
    const headers = new Headers({
      "Content-Type": file.mime,
      "Cache-Control": "private, no-store",
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    });
    let offset = 0,
      end = file.size - 1;
    const range = req.headers.get("range");
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m && (m[1] || m[2])) {
        offset = m[1] ? Number(m[1]) : Math.max(0, file.size - Number(m[2]));
        end = m[1] && m[2] ? Math.min(Number(m[2]), end) : end;
      } else offset = file.size;
      if (!Number.isSafeInteger(offset) || offset > end) {
        headers.set("Content-Range", "bytes */" + file.size);
        return new Response(null, { status: 416, headers });
      }
      headers.set(
        "Content-Range",
        "bytes " + offset + "-" + end + "/" + file.size,
      );
    }
    headers.set("Content-Length", String(end - offset + 1));
    const object =
      req.method === "HEAD"
        ? await bucket.head(file.key)
        : await bucket.get(
            file.key,
            range ? { range: { offset, length: end - offset + 1 } } : undefined,
          );
    if (!object) throw new LibraryError("Arquivo indisponível.", 404);
    return new Response(
      "body" in object ? (object.body as ReadableStream) : null,
      { headers, status: range ? 206 : 200 },
    );
  } catch (e) {
    return errorReply(e);
  }
}
export const HEAD = GET;
