import { fileRetired, personalFileKey as key } from "../../../lixeira/purge";
import { activeItem } from "../../../lixeira/server";
import { env } from "cloudflare:workers";
import { fingerprint } from "../../../conteudo/server";
import { noteAccess, parseId, fail, reply, spaceRequest } from "../../../meu-espaco/server";

export const dynamic = "force-dynamic";
const maxBytes = 15 * 1024 * 1024;

function detectedType(bytes: Uint8Array) {
  const starts = (...value: number[]) => value.every((b,i)=>bytes[i]===b);
  const ascii = (offset:number,length:number) => String.fromCharCode(...bytes.subarray(offset,offset+length));
  if (starts(255,216,255)) return "image/jpeg";
  if (starts(137,80,78,71,13,10,26,10)) return "image/png";
  if (ascii(0,4)==="RIFF" && ascii(8,4)==="WEBP") return "image/webp";
  if (ascii(0,5)==="%PDF-") return "application/pdf";
  if (ascii(0,3)==="ID3" || (bytes[0]===255 && (bytes[1] & 0xe0)===0xe0 && (bytes[1] & 0x06)!==0)) return "audio/mpeg";
  if (ascii(4,4)==="ftyp" && ascii(8,4)==="M4A ") return "audio/mp4";
  return "";
}

export async function PUT(request: Request) {
  return spaceRequest(request, async ({db,id:owner}, query) => {
    const id = parseId(query);
    const name = (query.get("nome") || "").trim().replace(/[\u0000-\u001f\u007f/\\]/g,"_");
    if (!name || name.length > 240) return fail("Nome de arquivo inválido.");
    const bucket = env.BUCKET;
    if (!bucket) return fail("Armazenamento indisponível.",503);
    if (Number(request.headers.get("content-length")) > maxBytes) return fail("O limite é 15 MB por arquivo.",413);
    if (!request.body) return fail("Escolha um arquivo.");
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > maxBytes) { await reader.cancel(); return fail("O limite é 15 MB por arquivo.",413); }
      chunks.push(chunk.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
    const mime = detectedType(bytes);
    if (!mime) return fail("Use JPG, PNG, WebP, PDF, MP3 ou M4A válido.",415);
    const hash = await fingerprint(bytes.buffer);
    const metadata = {owner,name,hash};
    if (await fileRetired(db,key(id))) return fail("Este arquivo foi excluído.",409);
    const stored = await bucket.put(key(id),bytes,{ onlyIf:{etagDoesNotMatch:"*"}, httpMetadata:{contentType:mime}, customMetadata:metadata });
    if (!stored) {
      const existing = await bucket.head(key(id));
      if (!existing || Object.entries(metadata).some(([k,v]) => existing.customMetadata?.[k] !== v))
        return fail("Este identificador já pertence a outro envio.",409);
    }
    await db.prepare(`INSERT INTO space_attachments(id,owner,name,mime,size,hash)
      SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM workspace_purge_files WHERE key=?) ON CONFLICT(id) DO NOTHING`)
      .bind(id,owner,name,mime,size,hash,key(id)).run();
    if (await fileRetired(db,key(id))) {
      await bucket.delete(key(id));
      return fail("Este arquivo foi excluído.",409);
    }
    const saved = await db.prepare("SELECT id,name,mime,size FROM space_attachments WHERE id=? AND owner=? AND hash=?").bind(id,owner,hash).first();
    return saved ? reply(saved,201) : fail("Arquivo indisponível.",404);
  });
}

export async function GET(request: Request) {
  return spaceRequest(request, async ({db,id:viewer},query) => {
    const id = parseId(query);
    const file = await db.prepare(`SELECT a.name,a.mime FROM space_attachments a WHERE a.id=? AND ((a.owner=? AND (
      NOT EXISTS(SELECT 1 FROM space_file_refs f WHERE f.id=a.id)
      OR EXISTS(SELECT 1 FROM space_file_refs f WHERE f.id=a.id AND ${activeItem("capture","f.target","a.owner")} AND f.kind='capture')
      OR EXISTS(SELECT 1 FROM space_file_refs f WHERE f.id=a.id AND ${activeItem("note","f.target","a.owner")} AND f.kind='note')
      )) OR EXISTS(
      SELECT 1 FROM space_notes n JOIN space_note_versions v ON v.note=n.id AND v.revision=n.revision
      WHERE ${noteAccess("n")} AND (a.id IN(SELECT value FROM json_each(v.document,'$.attachmentIds')) OR EXISTS(
        SELECT 1 FROM json_each(v.document,'$.sections') s JOIN json_each(s.value,'$.blocks') b
        WHERE json_extract(b.value,'$.type')='image' AND json_extract(b.value,'$.attachment')=a.id))))`)
      .bind(id,viewer,viewer,viewer).first<{name:string;mime:string}>();
    if (!file) return fail("Arquivo indisponível.",404);
    const object = await env.BUCKET?.get(key(id));
    if (!object) return fail("Arquivo indisponível.",404);
    const inline = file.mime.startsWith("image/") && !query.has("baixar");
    const name = encodeURIComponent(file.name).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16));
    return new Response(object.body,{ headers: {
      "Content-Type":file.mime, "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff",
      "Content-Security-Policy":"sandbox; default-src 'none'",
      "Content-Disposition":`${inline ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
    }});
  });
}
