import { env } from "cloudflare:workers";
import { canAccessBrand, getCrmMember } from "../../../crm/session";
import {
  brandsFor,
  fail,
  fingerprint,
  maxFile,
  reply,
  sameOrigin,
  stageKey,
  uuid,
} from "../../../conteudo/server";
import type { Asset } from "../../../conteudo/model";

import { archiveConflictMessage, isBrandArchived } from "../../../lixeira/server";

export const dynamic = "force-dynamic";

function fileType(bytes: Uint8Array) {
  const lead = (values: number[], offset = 0) =>
    values.every((v, i) => bytes[i + offset] === v);
  if (lead([255, 216, 255])) return "image/jpeg";
  if (lead([137, 80, 78, 71, 13, 10, 26, 10])) return "image/png";
  if (lead([82, 73, 70, 70]) && lead([87, 69, 66, 80], 8)) return "image/webp";
  if (lead([37, 80, 68, 70, 45])) return "application/pdf";
  const major = new TextDecoder().decode(bytes.subarray(8, 12));
  const boxLength = bytes.length >= 16 ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0) : 0;
  if (boxLength >= 16 && boxLength <= bytes.length && lead([102, 116, 121, 112], 4) &&
    /^(?:isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(major)) return "video/mp4";
  return "";
}
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para enviar arquivos.", 401);
    const bucket = env.BUCKET;
    if (!bucket) return fail("Armazenamento local indisponível.", 503);
    const url = new URL(request.url);
    const brand = url.searchParams.get("marca") || "",
      token = url.searchParams.get("envio") || "";
    const name = (url.searchParams.get("nome") || "").trim();
    if (!(await canAccessBrand(session, brand))) return fail("Marca indisponível.", 404);
    if (await isBrandArchived(session.db, brand)) return fail(archiveConflictMessage, 409);
    if (!uuid.safeParse(token).success || !name || name.length > 240)
      return fail("Identificador ou nome inválido.");
    if (!(await brandsFor(session)).some((b) => b.id === brand && b.active))
      return fail("Marca indisponível.", 404);
    if (Number(request.headers.get("content-length")) > maxFile)
      return fail("O arquivo excede 15 MB.", 413);
    if (!request.body) return fail("Arquivo vazio.");
    const reader = request.body.getReader(),
      chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxFile) {
        await reader.cancel();
        return fail("O arquivo excede 15 MB.", 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let pos = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, pos);
      pos += chunk.length;
    }
    const type = fileType(bytes);
    if (!type) return fail("Use um arquivo JPG, PNG, WebP, PDF ou MP4 válido.", 415);
    const key = stageKey(brand, session.id, token),
      hash = await fingerprint(bytes.buffer);
    const existing = await bucket.head(key);
    if (existing) {
      if (
        existing.customMetadata?.hash !== hash ||
        existing.customMetadata?.name !== name
      )
        return fail("Este envio está reservado para outro arquivo.", 409);
    } else {
      if (await isBrandArchived(session.db, brand)) return fail(archiveConflictMessage, 409);
      const stored = await bucket.put(key, bytes, {
        httpMetadata: { contentType: type },
        customMetadata: { hash, name },
        onlyIf: { etagDoesNotMatch: "*" },
      });
      if (!stored) {
        const winner = await bucket.head(key);
        if (
          winner?.customMetadata?.hash !== hash ||
          winner.customMetadata?.name !== name
        )
          return fail("Este envio foi usado em outra sessão.", 409);
      }
    }
    return reply({ key: token, name, type, size });
  } catch {
    return fail(
      "O arquivo não foi confirmado. Tente o mesmo envio novamente.",
      503,
    );
  }
}
export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para acessar o arquivo.", 401);
    const url = new URL(request.url),
      brand = url.searchParams.get("marca") || "";
    if (!(await canAccessBrand(session, brand))) return fail("Marca indisponível.", 404);
    const ref = await session.db
      .prepare(
        "SELECT data FROM hub_entries WHERE kind='asset' AND brand=? AND id=? AND version=?",
      )
      .bind(
        brand,
        url.searchParams.get("ativo"),
        Number(url.searchParams.get("versao")),
      )
      .first<{ data: string }>();
    const asset = ref ? (JSON.parse(ref.data) as Asset) : null;
    const bucket = env.BUCKET;
    if (!bucket || !asset?.file) return fail("Arquivo indisponível.", 404);
    const key = stageKey(brand, asset.fileOwner, asset.file.key);
    const isVideo = asset.file.type === "video/mp4";
    const requestedRange = isVideo ? request.headers.get("Range") : null;
    let selection: { offset: number; length: number } | undefined;
    if (requestedRange) {
      const range = /^bytes=(\d*)-(\d*)$/.exec(requestedRange);
      const total = asset.file.size;
      const first = range?.[1] ? Number(range[1]) : total - Number(range?.[2] || 0);
      const last = range?.[1] && range[2] ? Math.min(total - 1, Number(range[2])) : total - 1;
      const offset = Math.max(0, first);
      if (!range || !Number.isSafeInteger(first) || !Number.isSafeInteger(last) || offset >= total || last < offset)
        return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + total } });
      selection = { offset, length: last - offset + 1 };
    }
    const file = await bucket.get(key, selection ? { range: selection } : undefined);
    if (!file) return fail("Arquivo indisponível.", 404);
    const headers = new Headers({
      "Content-Type": asset.file.type,
      "Content-Length": String(selection?.length || file.size),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    });
    if (isVideo) headers.set("Accept-Ranges", "bytes");
    if (selection) headers.set("Content-Range", `bytes ${selection.offset}-${selection.offset + selection.length - 1}/${file.size}`);
    headers.set(
      "Content-Disposition",
      (asset.file.type === "application/pdf" || url.searchParams.has("baixar") ? "attachment" : "inline") +
        "; filename*=UTF-8''" +
        encodeURIComponent(asset.file.name).replace(
          /['()]/g,
          (c) => "%" + c.charCodeAt(0).toString(16),
        ),
    );
    return new Response(file.body, { headers, status: selection ? 206 : 200 });
  } catch {
    return fail("Não foi possível abrir o arquivo.", 503);
  }
}
