import { z } from "zod";
import { readJsonRequest } from "../../../../lib/http-body";
import { reply } from "../../../conteudo/server";
import { access, errorReply } from "../../../conteudo/biblioteca/server";
import { createMuseKey, getMuseSettings, revokeMuseKey } from "../../../conteudo/biblioteca/knowledge-server";

export const dynamic = "force-dynamic";

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create") }).strict(),
  z.object({ action: z.literal("revoke"), id: z.string().uuid() }).strict(),
]);

export async function GET(request: Request) {
  try {
    const { db, query } = await access(request, true);
    const page = z.coerce.number().int().min(1).max(1000).parse(query.get("page") ?? 1);
    return reply(await getMuseSettings(db, page));
  } catch (error) {
    return errorReply(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, session } = await access(request, true);
    const input = command.parse(await readJsonRequest(request));
    if (input.action === "create") return reply({ token: await createMuseKey(db, session.id) }, 201);
    await revokeMuseKey(db, input.id);
    return reply({ revoked: true });
  } catch (error) {
    return errorReply(error);
  }
}
