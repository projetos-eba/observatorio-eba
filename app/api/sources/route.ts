import { readJsonRequest, RequestBodyError } from "../../../lib/http-body";
import { canAccessBrand, getCrmMember } from "../../crm/session";
import { fail, reply, sameOrigin } from "../../conteudo/server";
import { collectNews, readNews } from "../../radar/news";
import { radarSeed } from "../../../lib/radar-seed";
import { today } from "../../crm/model";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para abrir o Radar.", 401);
    if (!(await canAccessBrand(session, "eba"))) return fail("Fontes indisponíveis para esta marca.", 403);
    const query = new URL(request.url).searchParams;
    const page = Math.max(1, Math.min(10000, Number.parseInt(query.get("pagina") || "", 10) || 1));
    const data = await readNews(session.db, page, query.get("relevantes") === "1");
    return reply({ ...data, items: data.groups.map(({ items }) => items[0]), sources: data.history[0]?.sources || [], admin: session.admin });
  } catch { return fail("Não foi possível carregar as notícias.", 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para abrir o Radar.", 401);
    const body = await readJsonRequest(request) as { id?: unknown } | null;
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => key !== "id")) return fail("Solicitação inválida.");
    if (!Object.hasOwn(body, "id")) {
      if (!session.admin) return fail("A coleta manual é reservada a administradores.", 403);
      const result = await collectNews(session.db);
      let message = result.status === "running" ? "Já existe uma coleta em andamento." : "A coleta desta hora já foi registrada.";
      if (result.status === "collected") {
        message = result.healthy === 0 ? "As fontes estão indisponíveis. O histórico anterior continua disponível." :
          result.healthy < result.total ? "Coleta parcial. Confira as fontes no histórico." : "Coleta concluída.";
      }
      return reply({ ok: true, message });
    }
    if (!(await canAccessBrand(session, "eba"))) return fail("Fontes indisponíveis para esta marca.", 403);
    if (typeof body.id !== "string" || !/^[0-9a-f]{64}$/.test(body.id)) return fail("Notícia inválida.");
    const article = await session.db.prepare("SELECT groupId,title,summary,source,sourceDate,url FROM radar_news WHERE id=?")
      .bind(body.id).first<{ groupId: string; title: string; source: string; url: string; sourceDate: string; summary: string }>();
    if (!article) return fail("Notícia indisponível.", 404);
    const known = radarSeed.records.find((record) => record.url === article.url) ||
      await session.db.prepare("SELECT id FROM store_entries WHERE collection='records' AND json_extract(data,'$.url')=? LIMIT 1")
        .bind(article.url).first<{ id: string }>();
    const id = known?.id || "noticia-" + article.groupId;
    if (!known) {
      const { title, summary, source, sourceDate, url } = article;
      await session.db.prepare("INSERT OR IGNORE INTO store_entries(collection,id,data,revision) VALUES('records',?,?,1)")
        .bind(id, JSON.stringify({
          title, summary, source, sourceDate, url, id, date: today(), status: "A avaliar", stage: "Impulsionar", impact: "Médio", priority: "Média",
          theme: "", owner: "", niches: [], changed: "", why: "", opportunity: "", risks: "", decision: "", next: "",
        })).run();
    }
    return reply({ href: "/radar?" + new URLSearchParams({ analise: id }) + "#radar" });
  } catch (error) {
    if (error instanceof RequestBodyError) return fail(error.message, error.status);
    return fail("Não foi possível concluir a operação no Radar.", 503);
  }
}
