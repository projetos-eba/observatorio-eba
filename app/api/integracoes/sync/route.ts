import {processOne} from "../../../../worker/biblioteca/queue";
import { env } from "cloudflare:workers";
import { fail, reply } from "../../../conteudo/server";
import { runWorkspaceSchedule } from "../../../../worker/workspace-schedule";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(request.url).hostname,
  );
  if (
    !local ||
    !env.EBA_INTEGRATION_SCHEDULER ||
    request.headers.get("Authorization") !==
      "Bearer " + env.EBA_INTEGRATION_SCHEDULER
  )
    return fail("Rota disponível para a rotina local.", 403);
  if (!env.DB) return fail("Banco indisponível.", 503);
  try {
    if(new URL(request.url).searchParams.has("biblioteca")){
      if(!env.BUCKET)return fail("Armazenamento indisponível.",503);
      return reply({processed:await processOne({...env,DB:env.DB,BUCKET:env.BUCKET})});
    }
    await runWorkspaceSchedule(env.DB, /^[a-f0-9]{64}$/i.test(env.EBA_INTEGRATION_KEY || ""), false);
    return reply({ ok: true });
  } catch {
    return fail("A rotina tentará novamente.", 503);
  }
}
