import { LibraryError } from "./server";
async function slice(
  bucket: R2Bucket,
  key: string,
  offset: number,
  length: number,
) {
  const obj = await bucket.get(key, { range: { offset, length } });
  if (!obj) throw new LibraryError("Arquivo incompleto.");
  return new Uint8Array(await obj.arrayBuffer());
}
export async function validateMedia(
  bucket: R2Bucket,
  key: string,
  mime: string,
  size: number,
) {
  if (mime === "application/pdf") {
    const { PDFDocument } = await import("pdf-lib");
    const bytes = await slice(bucket, key, 0, size);
    try {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      if (doc.getPageCount() > 200) throw new Error();
    } catch {
      throw new LibraryError(
        "Use um PDF legível, sem senha e com até 200 páginas.",
        422,
      );
    }
    return;
  }
  // Read only the ISO BMFF box headers. Large video payloads stay in R2.
  const decoder = new TextDecoder();
  async function box(offset: number, limit: number) {
    if (offset + 8 > limit)
      throw new LibraryError("Cabeçalho de vídeo incompleto.");
    const buf = await slice(bucket, key, offset, Math.min(16, limit - offset)),
      dv = new DataView(buf.buffer);
    const first = dv.getUint32(0),
      header = first === 1 ? 16 : 8;
    const length =
      first === 1 ? Number(dv.getBigUint64(8)) : first || limit - offset;
    if (
      !Number.isSafeInteger(length) ||
      length < header ||
      offset + length > limit
    )
      throw new LibraryError("Estrutura de vídeo inválida.");
    return {
      type: decoder.decode(buf.slice(4, 8)),
      start: offset + header,
      end: offset + length,
    };
  }
  let offset = 0,
    limit = size;
  for (let i = 0; i < 160 && offset < limit; i++) {
    const b = await box(offset, limit);
    if (b.type === "moov") {
      offset = b.start;
      limit = b.end;
      continue;
    }
    if (b.type === "mvhd") {
      const buf = await slice(
          bucket,
          key,
          b.start,
          Math.min(40, b.end - b.start),
        ),
        dv = new DataView(buf.buffer);
      const v = buf[0],
        scale = dv.getUint32(v ? 20 : 12),
        duration = v ? Number(dv.getBigUint64(24)) : dv.getUint32(16);
      if (!scale || !duration || duration / scale > 3600)
        throw new LibraryError("O vídeo deve ter até 60 minutos.", 422);
      return;
    }
    offset = b.end;
  }
  throw new LibraryError("Não foi possível confirmar a duração do vídeo.", 422);
}
