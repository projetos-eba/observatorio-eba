type WireBody = Pick<Request, "body" | "headers">;

export class RequestBodyError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "RequestBodyError";
  }
}

export async function readBoundedText(message: WireBody, limit: number) {
  if (Number(message.headers.get("Content-Length")) > limit)
    throw new RequestBodyError("A solicitação excede o limite de tamanho.", 413);
  if (!message.body) return "";
  const reader = message.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const chunks: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new RequestBodyError("A solicitação excede o limite de tamanho.", 413);
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return chunks.join("");
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function readJsonRequest(request: Request, limit = 8192): Promise<unknown> {
  const contentType = request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new RequestBodyError("Envie os dados em JSON.", 415);
  try {
    return JSON.parse(await readBoundedText(request, limit)) as unknown;
  } catch (error) {
    if (error instanceof RequestBodyError) throw error;
    throw new RequestBodyError("O corpo da solicitação contém JSON inválido.", 400);
  }
}
